/**
 * demoInterceptor.js — Seamless Client-Side Mock / Demo Service Layer
 *
 * Intercepts requests when:
 * 1. VITE_DEMO_MODE=true is set at build time, OR
 * 2. The page runs on a preview host with no backend (*.vercel.app, *.surge.sh, *.trycloudflare.com), OR
 * 3. The session came from the mock demo login (access token 'test-token').
 * Set VITE_DEMO_MODE=false to disable demo mode everywhere. See isDemoSession().
 *
 * Supports in-memory mutations (creating an RFQ, adding quotes, updating stages)
 * so the friend can experience full interactive fidelity.
 */

import { rateStatus, normalizeRate, matchesRate, rateSummary } from '../pages/dashboard/RateManagement/rateModel';
import {
  DEMO_USER,
  DEMO_ORG,
  DEMO_CUSTOMERS,
  DEMO_LEADS,
  DEMO_RFQS,
  DEMO_QUOTATIONS,
  DEMO_BOOKINGS,
  DEMO_SHIPMENTS,
  DEMO_INVOICES,
  DEMO_MISSION_CONTROL,
  DEMO_RATES,
  DEMO_AIR_RATE_CARDS,
  DEMO_AIR_RFQ,
  DEMO_CONTRACTS,
  DEMO_DOCUMENTS,
  DEMO_DEBIT_NOTES,
  DEMO_CREDIT_NOTES,
  DEMO_RECOMMENDATIONS,
  DEMO_APPROVALS,
  DEMO_TEAM_MEMBERS,
  DEMO_INVITATIONS,
  DEMO_ROLES,
  DEMO_CARRIER_INTEGRATIONS,
} from './demoMockData.js';
import { buildQuotationPdfBlob } from '../pages/dashboard/Quotations/utils/quotationPdfGenerator.js';
import { matchesShipmentQuery, shipmentKpis } from '../pages/dashboard/Shipments/shipmentListModel';
import { matchesQuotationStatus, quotationSummary, shouldAutoExpire } from '../pages/dashboard/Quotations/quotationStatus.js';
import { buildLogisticsDocumentPdfBlob } from '../pages/dashboard/Documents/utils/logisticsDocumentPdfGenerator.js';
import { applyRfqQuery } from '../pages/dashboard/RFQ/utils/rfqListModel';
import { bookingKpis, matchesBookingFilter } from '../pages/dashboard/Bookings/bookingGroups';
import { listCustomers, customerKpis, healthStatusFromScore } from '../pages/dashboard/Customers/customerModel';
import { contractOverview, effectiveContractStatus } from '../pages/dashboard/Contracts/contractModel';
import { approvalStats, decide as decideApproval } from '../pages/dashboard/Approvals/approvalModel';
import { applyInvoiceQuery, effectiveInvoiceStatus, invoiceKpis, withEffectiveStatus } from '../pages/dashboard/Finance/invoiceModel';
import { buildDemoMissionControl } from './demoMissionControl';
import { priceRateCard } from '../pages/dashboard/RateManagement/airRateSheet';
import { chargeableWeightKg, isAir } from '../utils/air';
import { buildRfqDocuments, canChangeDocStatus } from './demoRfqDocuments';
import { buildShipmentDocuments } from './demoShipmentDocuments';
import { buildReport } from '../pages/dashboard/Reports/reportModel';
import { cleanActivity, launchProblem, outreachAnalytics, stepProblem } from '../pages/dashboard/Outreach/outreachModel';
import { buildAlerts, mergeAlerts } from '../pages/dashboard/Notifications/notificationModel';

function loadStore(key, fallback) {
  try {
    const saved = localStorage.getItem(`freel_demo_${key}`);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(fallback)) {
        if (Array.isArray(parsed) && parsed.length >= fallback.length) {
          return parsed;
        }
      } else if (parsed && typeof parsed === 'object') {
        return { ...fallback, ...parsed };
      }
    }
    if (Array.isArray(fallback)) {
      return [...fallback];
    }
    return fallback && typeof fallback === 'object' ? { ...fallback } : fallback;
  } catch {
    if (Array.isArray(fallback)) {
      return [...fallback];
    }
    return fallback && typeof fallback === 'object' ? { ...fallback } : fallback;
  }
}

function saveStore(key, data) {
  try {
    localStorage.setItem(`freel_demo_${key}`, JSON.stringify(data));
  } catch {}
}

// Mutable store for interactive demo session (persisted in browser localStorage)
let rfqsStore = loadStore('rfqs', DEMO_RFQS);
// The demo air RFQ is added to saved demo sessions that predate it.
if (!rfqsStore.some((r) => r.id === DEMO_AIR_RFQ.id)) rfqsStore = [DEMO_AIR_RFQ, ...rfqsStore];
let airRateCardsStore = loadStore('air_rate_cards', DEMO_AIR_RATE_CARDS);
// Carrier quotes added on an RFQ's Quotes tab in demo mode.
let rfqCarrierQuotesStore = loadStore('rfq_carrier_quotes', []);
// v2: demo quotes now have validity dates relative to today; older saved
// copies had fixed 2026 dates that would all show as expired.
// v3: only the air sample quotation remains; the older sea samples were removed.
const QUOTATIONS_STORE_KEY = 'quotations_v3';
let quotationsStore = loadStore(QUOTATIONS_STORE_KEY, DEMO_QUOTATIONS);
let bookingsStore = loadStore('bookings_v2', DEMO_BOOKINGS);
let shipmentsStore = loadStore('shipments_v3', DEMO_SHIPMENTS);
let customersStore = loadStore('customers', DEMO_CUSTOMERS);
let leadsStore = loadStore('leads', DEMO_LEADS);
// Outreach starts empty in demo mode; what you create is kept like the other demo records.
let outreachStore = loadStore('outreach', { campaigns: [], steps: [], audience: [], activities: [], nextId: 1 });
let invoicesStore = loadStore('invoices', DEMO_INVOICES);
let ratesStore = loadStore('rates', DEMO_RATES);
let contractsStore = loadStore('contracts', DEMO_CONTRACTS);
let documentsStore = loadStore('documents', DEMO_DOCUMENTS);
let rfqDocumentsStore = loadStore('rfq_documents', []);
let debitNotesStore = loadStore('debit_notes', DEMO_DEBIT_NOTES);
let creditNotesStore = loadStore('credit_notes', DEMO_CREDIT_NOTES);
let recommendationsStore = loadStore('recommendations', DEMO_RECOMMENDATIONS);
// v2: demo approvals now use the backend's shape (status 'Pending', requester id).
const APPROVALS_STORE_KEY = 'approvals_v3';
let approvalsStore = loadStore(APPROVALS_STORE_KEY, DEMO_APPROVALS);
// Built from the demo records by the server's rules (see syncDemoAlerts); the
// old fixed sample alerts no longer matched the records.
let notificationsStore = loadStore('notifications_v2', []);
let teamMembersStore = loadStore('team_members', DEMO_TEAM_MEMBERS);
let invitationsStore = loadStore('invitations', DEMO_INVITATIONS);
let rolesStore = loadStore('roles', DEMO_ROLES);
let carrierIntegrationsStore = loadStore('carrier_integrations', DEMO_CARRIER_INTEGRATIONS);
let orgProfileStore = loadStore('org_profile', DEMO_ORG);
let notificationsConfigStore = loadStore('notifications_config', {
  email_notifications: true,
  sms_notifications: true,
  rfq_alerts: true,
  shipment_exceptions: true,
  daily_digest: false,
});

// Preview/static hosts that have no backend behind them and always run on mock data.
const DEMO_PREVIEW_HOST_SUFFIXES = ['.vercel.app', '.surge.sh', '.trycloudflare.com'];

// Access token issued by the mock /auth/login handler below.
const DEMO_ACCESS_TOKEN = 'test-token';

/**
 * Explicit build-time override: VITE_DEMO_MODE=true forces demo mode on,
 * VITE_DEMO_MODE=false forces it off. Anything else defers to runtime detection.
 */
function demoMissionControl() {
  return buildDemoMissionControl({
    customers: customersStore,
    leads: leadsStore,
    rfqs: rfqsStore,
    quotations: quotationsStore,
    bookings: bookingsStore,
    shipments: shipmentsStore,
    invoices: invoicesStore,
    approvals: approvalsStore,
    contracts: contractsStore,
    documents: documentsStore,
    outreach: outreachStore.campaigns || [],
    org: orgProfileStore,
  });
}

/**
 * Whether sign-in may fall back to the demo workspace when the server can't
 * be reached: only builds that opt in (VITE_DEMO_MODE=true) or preview hosts.
 */
export function demoSignInAllowed() {
  const override = getDemoModeOverride();
  if (override !== null) return override;
  if (typeof window === 'undefined') return false;
  const host = (window.location.hostname || '').toLowerCase();
  return DEMO_PREVIEW_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

function getDemoModeOverride() {
  const raw = String(import.meta.env?.VITE_DEMO_MODE ?? '').trim().toLowerCase();
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return null;
}

/**
 * Decides whether API calls are served from the client-side mock store.
 *
 * Fails closed: real hosts (including production) talk to the real backend
 * unless the build opts in with VITE_DEMO_MODE=true or the session was
 * created by the mock login (access token === 'test-token').
 */
export function isDemoSession() {
  const override = getDemoModeOverride();
  if (override !== null) return override;

  if (typeof window !== 'undefined') {
    const host = (window.location.hostname || '').toLowerCase();
    if (DEMO_PREVIEW_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
      return true;
    }
  }

  try {
    return localStorage.getItem('freel_access_token') === DEMO_ACCESS_TOKEN;
  } catch {
    return false;
  }
}

export function handleMockRequest(path, opts = {}) {
  const method = (opts.method || 'GET').toUpperCase();
  const cleanPath = path.split('?')[0];

  // ── Auth Endpoints ──────────────────────────────────────────────────────────
  if (cleanPath === '/auth/me') {
    return {
      success: true,
      data: {
        user: DEMO_USER,
        org: DEMO_ORG,
        role: DEMO_USER.role,
      },
    };
  }

  if (cleanPath === '/auth/login' || cleanPath.endsWith('/auth/login')) {
    let body = {};
    try {
      body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
    } catch {}
    const email = body.email || DEMO_USER.email;
    return {
      success: true,
      access_token: 'test-token',
      id_token: 'test-token',
      refresh_token: 'demo-refresh-token',
      expires_in: 86400,
      user: {
        ...DEMO_USER,
        email: email,
      },
      org: DEMO_ORG,
      role: DEMO_USER.role,
    };
  }

  // ── Dashboard Mission Control ───────────────────────────────────────────────
  if (cleanPath.includes('/dashboard/mission-control') || cleanPath === '/api/v1/dashboard/mission-control') {
    // Built from the demo's own records with the server's rules (it used to be
    // a fixed object with invented figures).
    const missionPayload = demoMissionControl();
    return { success: true, data: missionPayload, ...missionPayload };
  }

  // The general activity feed only; outreach activities are handled below.
  if (cleanPath.includes('/activities') && !cleanPath.startsWith('/api/v1/outreach')) {
    return {
      success: true,
      data: demoMissionControl().recent_activity,
      activities: demoMissionControl().recent_activity,
    };
  }

  // ── RFQ Endpoints ───────────────────────────────────────────────────────────
  if (cleanPath === '/api/v1/rfqs' || cleanPath === '/api/v1/rfqs/') {
    if (method === 'POST') {
      let body = {};
      try {
        body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
      } catch {}
      const nextId = rfqsStore.length > 0 ? Math.max(...rfqsStore.map((r) => r.id || 0)) + 1 : 101;
      const rfqNum = body.rfq_number || `RFQ-2026-DEV-${String(nextId).padStart(3, '0')}`;
      const newRfq = {
        id: nextId,
        org_id: 1,
        rfq_number: rfqNum,
        lead_id: body.lead_id || null,
        customer_id: body.customer_id || 101,
        customer_name: body.customer_name || 'Apex Global Logistics Corp',
        origin: body.origin || 'Nhava Sheva (INNSA)',
        // An airport typed in the New RFQ form (BOM) is its own code; rate cards match on it.
        origin_code: body.origin_code || (/^[A-Za-z]{3}$/.test(body.origin || '') ? body.origin.toUpperCase() : 'INNSA'),
        destination: body.destination || 'Rotterdam (NLRTM)',
        destination_code: body.destination_code || (/^[A-Za-z]{3}$/.test(body.destination || '') ? body.destination.toUpperCase() : 'NLRTM'),
        incoterms: body.incoterms || 'FOB',
        stage: 'STAGE_RFQ_CREATED',
        status: body.status || 'DRAFT',
        health_score: 85,
        target_date: body.target_date || '2026-12-01',
        cargo_ready_date: body.cargo_ready_date || '2026-11-20',
        transport_mode: body.transport_mode || 'OCEAN_FCL',
        equipment_type: body.equipment_type || '40HC',
        quantity: body.quantity || 1,
        weight_kg: body.weight_kg || body.items?.[0]?.weight_kg || 15000,
        volume_cbm: body.volume_cbm || body.items?.[0]?.volume_cbm || 30,
        commodity: body.commodity || body.items?.[0]?.description || 'General Industrial Cargo',
        items: body.items || [
          {
            id: 1,
            description: body.commodity || 'General Industrial Cargo',
            quantity: body.quantity || 1,
            equipment_type: body.equipment_type || '40HC',
            weight_kg: body.weight_kg || 15000,
            volume_cbm: body.volume_cbm || 30,
          },
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      // Connect Lead -> RFQ lineage
      if (body.lead_id && leadsStore) {
        const leadIdx = leadsStore.findIndex((l) => l.id === body.lead_id || String(l.id) === String(body.lead_id));
        if (leadIdx !== -1) {
          leadsStore[leadIdx] = {
            ...leadsStore[leadIdx],
            status: 'CONVERTED',
            rfq_id: nextId,
            rfq_number: rfqNum,
            updated_at: new Date().toISOString(),
          };
          saveStore('leads', leadsStore);
        }
      }

      rfqsStore = [newRfq, ...rfqsStore];
      saveStore('rfqs', rfqsStore);
      return { success: true, data: newRfq, ...newRfq };
    }
    // Filter, count and page like the real server does.
    const params = Object.fromEntries(new URLSearchParams(path.split('?')[1] || ''));
    const page = applyRfqQuery(rfqsStore, params);
    return {
      success: true,
      ...page,
      rfqs: page.data,
      total: page.total_count,
    };
  }

  // Single RFQ Detail
  if (cleanPath.startsWith('/api/v1/rfqs/')) {
    const parts = cleanPath.split('/');
    const rfqId = parseInt(parts[4], 10);
    const subRoute = parts[5];

    const rfq = rfqsStore.find((r) => r.id === rfqId) || rfqsStore[0];

    // RFQ documents, with the server's checklist and status rules.
    if (subRoute === 'documents') {
      const docId = parts[6] ? parseInt(parts[6], 10) : null;
      let body;
      try {
        body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
      } catch {
        body = {};
      }
      const mine = () => rfqDocumentsStore.filter((d) => d.rfq_id === rfq.id);
      if (method === 'GET') return { success: true, data: buildRfqDocuments(mine()) };
      if (method === 'POST' && !docId) {
        const now = new Date().toISOString();
        const doc = {
          id: rfqDocumentsStore.reduce((m, d) => Math.max(m, d.id), 0) + 1,
          org_id: 1,
          rfq_id: rfq.id,
          document_type: String(body.document_type || 'OTHER').toUpperCase(),
          document_name: body.document_name || body.document_type || 'Document',
          description: body.description || null,
          status: body.file_name ? 'UPLOADED' : 'REQUESTED',
          file_name: body.file_name || null,
          file_url: body.file_url || null,
          file_size: body.file_size || null,
          mime_type: body.mime_type || null,
          uploaded_by: DEMO_USER?.full_name || 'Demo user',
          uploaded_at: now,
          expires_at: body.expires_at || null,
          created_at: now,
          updated_at: now,
        };
        rfqDocumentsStore = [doc, ...rfqDocumentsStore];
        saveStore('rfq_documents', rfqDocumentsStore);
        return { success: true, data: doc };
      }
      const idx = rfqDocumentsStore.findIndex((d) => d.id === docId && d.rfq_id === rfq.id);
      if (idx === -1) return { success: false, status: 404, error: { message: 'Document not found.' } };
      if (parts[7] === 'status' && (method === 'PATCH' || method === 'PUT')) {
        const target = String(body.status || '').toUpperCase();
        if (!canChangeDocStatus(rfqDocumentsStore[idx].status, target)) {
          return { success: false, status: 400, error: { message: `A ${rfqDocumentsStore[idx].status.toLowerCase().replaceAll('_', ' ')} document can't be marked ${target.toLowerCase().replaceAll('_', ' ')}.` } };
        }
        rfqDocumentsStore[idx] = {
          ...rfqDocumentsStore[idx],
          status: target,
          rejection_reason: target === 'REJECTED' ? body.rejection_reason || null : null,
          reviewed_by: DEMO_USER?.full_name || 'Demo user',
          reviewed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        saveStore('rfq_documents', rfqDocumentsStore);
        return { success: true, data: rfqDocumentsStore[idx] };
      }
      if (method === 'DELETE') {
        rfqDocumentsStore = rfqDocumentsStore.filter((_, i) => i !== idx);
        saveStore('rfq_documents', rfqDocumentsStore);
        return { success: true, data: { deleted: true } };
      }
    }

    if (subRoute === 'stage') {
      let body = {};
      try {
        body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
      } catch {}
      rfq.stage = body.stage || rfq.stage;
      return { success: true, data: rfq };
    }

    if (subRoute === 'air-offers') {
      if (!isAir(rfq.transport_mode)) return { success: false, status: 400, error: 'airline offers are only for air RFQs' };
      const items = rfq.items || [];
      const kg = chargeableWeightKg(items.reduce((t, i) => t + (Number(i.weight_kg) || 0), 0), items.reduce((t, i) => t + (Number(i.volume_cbm) || 0), 0));
      if (!kg) return { success: false, status: 400, error: "add the cargo's weight or volume to the RFQ to get airline offers" };
      const ready = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
      const offers = airRateCardsStore
        .filter((c) => c.origin_airport === rfq.origin_code && c.destination_airport === rfq.destination_code
          && c.valid_from.slice(0, 10) <= ready && c.valid_to.slice(0, 10) >= ready)
        .map((c) => {
          const p = priceRateCard(c, kg);
          return {
            airline: c.airline_name, airline_code: c.airline_code, flights: [], currency: c.currency,
            rate_per_kg: p.rate_per_kg, total: p.total, surcharges: p.surcharges, weight_break: p.weight_break,
            valid_until: `${c.valid_to.slice(0, 10)}T12:00:00Z`, source: 'RATE_CARD', rate_card_id: c.id,
          };
        })
        .sort((a, b) => a.total - b.total);
      if (!offers.length) {
        return { success: false, status: 400, error: `no air rate card for ${rfq.origin_code} → ${rfq.destination_code} is valid on that date, and live airline offers are not connected yet. Add a rate card under Rate Management, or enter the airline's price as a manual quote.` };
      }
      return { success: true, data: { provider: '', simulated: false, chargeable_weight_kg: kg, offers } };
    }

    if (subRoute === 'quotes') {
      if (method === 'POST' && !parts[6]) {
        let body;
        try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {}; } catch { body = {}; }
        const buy = Number(body.buy_price) || 0;
        const sell = Number(body.sell_price) || 0;
        const quote = {
          ...body,
          id: Date.now(),
          rfq_id: rfqId,
          status: 'RECEIVED',
          buy_price: buy,
          sell_price: sell,
          margin_amount: Math.round((sell - buy) * 100) / 100,
          margin_percentage: sell > 0 ? Math.round(((sell - buy) / sell) * 1000) / 10 : 0,
          created_at: new Date().toISOString(),
        };
        rfqCarrierQuotesStore = [...rfqCarrierQuotesStore, quote];
        saveStore('rfq_carrier_quotes', rfqCarrierQuotesStore);
        return { success: true, data: quote };
      }
      if (method === 'GET' && !parts[6]) {
        // The Quotes tab reads { quotes, summary }, like the server's carrier quote list.
        return { success: true, data: { quotes: rfqCarrierQuotesStore.filter((q) => q.rfq_id === rfqId) } };
      }
      return { success: true, data: quotationsStore.filter((q) => q.rfq_id === rfqId) };
    }

    if (subRoute === 'bookings') {
      if (method === 'POST') {
        let body = {};
        try {
          body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
        } catch {}
        const newBooking = {
          id: Date.now(),
          org_id: 1,
          booking_number: body.booking_number || `BK-2026-DEV-${String(bookingsStore.length + 1).padStart(3, '0')}`,
          rfq_id: rfqId,
          rfq_number: rfq?.rfq_number || `RFQ-2026-DEV-${rfqId}`,
          quote_id: body.quote_id || 101,
          quote_sell_price: 2950.0,
          customer_id: rfq?.customer_id || 101,
          customer_name: rfq?.customer_name || 'Commercial Shipper',
          carrier_name: body.carrier_name || 'Maersk Line',
          carrier_scac: body.carrier_scac || 'MAEU',
          carrier_booking_reference: `CAR-${Date.now().toString().slice(-6)}`,
          carrier_booking_status: 'CONFIRMED',
          status: 'CONFIRMED',
          origin_port: body.origin_port || rfq?.origin || 'Nhava Sheva (INNSA)',
          destination_port: body.destination_port || rfq?.destination || 'Rotterdam (NLRTM)',
          vessel_name: body.vessel_name || 'MAERSK MC-KINNEY MOLLER',
          voyage_number: body.voyage_number || '2602E',
          etd: body.etd || new Date(Date.now() + 5 * 86400000).toISOString(),
          eta: body.eta || new Date(Date.now() + 22 * 86400000).toISOString(),
          si_cut_off: new Date(Date.now() + 3 * 86400000).toISOString(),
          vgm_cut_off: new Date(Date.now() + 4 * 86400000).toISOString(),
          cargo_summary: rfq?.commodity ? `Cargo: ${rfq.commodity}` : '2x40HC Commercial Container',
          container_count: 2,
          created_by: 'Varun Kanade',
          created_at: new Date().toISOString(),
        };
        bookingsStore = [newBooking, ...bookingsStore];
        saveStore('bookings_v2', bookingsStore);
        return { success: true, data: newBooking, ...newBooking };
      }
      return { success: true, data: bookingsStore.filter((b) => b.rfq_id === rfqId) };
    }

    if (subRoute === 'timeline') {
      return {
        success: true,
        data: [
          { id: 1, title: 'RFQ Created', actor: 'Varun Kanade', timestamp: rfq.created_at, status: 'DONE' },
          { id: 2, title: 'AI Extraction & Port Code Normalization', actor: 'AI Lead Agent', timestamp: rfq.created_at, status: 'DONE' },
          { id: 3, title: 'Carrier Rates Evaluated', actor: 'Pricing Engine', timestamp: rfq.updated_at, status: 'DONE' },
        ],
      };
    }

    if (subRoute === 'requirements-evaluation') {
      return {
        success: true,
        data: {
          operational_readiness: 95,
          grouped_requirements: [
            { group: 'Cargo Specifications', status: 'COMPLETE', score: 100 },
            { group: 'Incoterms & Routing', status: 'COMPLETE', score: 95 },
            { group: 'Customs & Compliance', status: 'VERIFIED', score: 90 },
          ],
        },
      };
    }

    return {
      success: true,
      data: rfq,
      ...rfq,
    };
  }

  // ── Quotations Endpoints ────────────────────────────────────────────────────
  if (cleanPath.startsWith('/api/v1/quotations')) {
    // As on the server: a quote the customer never answered before its
    // validity ended becomes Expired.
    let expiredAny = false;
    quotationsStore.forEach((q) => {
      if (shouldAutoExpire(q)) {
        q.status = 'EXPIRED';
        q.expired_at = new Date().toISOString();
        expiredAny = true;
      }
    });
    if (expiredAny) saveStore(QUOTATIONS_STORE_KEY, quotationsStore);
  }

  if (cleanPath === '/api/v1/quotations/summary') {
    const counts = quotationSummary(quotationsStore);
    return {
      success: true,
      data: {
        ...counts,
        total: counts.total_quotations,
        pending: counts.sent_count + counts.viewed_count,
        total_revenue: quotationsStore.reduce((acc, q) => acc + (q.total_amount || 0), 0),
      },
    };
  }

  if (cleanPath === '/api/v1/quotations' || cleanPath === '/api/v1/quotations/') {
    // Create Quotation: POST /api/v1/quotations
    if (method === 'POST') {
      let body = {};
      try {
        body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
      } catch {}

      const nextId = quotationsStore.length > 0 ? Math.max(...quotationsStore.map((q) => q.id || 0)) + 1 : 101;
      const quoteNum = body.quotation_number || `QT-2026-DEV-${String(nextId).padStart(3, '0')}`;
      
      const charges = (body.charges || body.line_items || [
        { id: 1, charge_category: 'FREIGHT', charge_code: 'BAS', charge_name: 'Base Ocean Freight', calculation_basis: 'PER_CONTAINER', quantity: 2, unit_price: 1100.0, cost_amount: 850.0, currency: body.currency || 'USD', total_amount: 2200.0 },
        { id: 2, charge_category: 'ORIGIN_TERMINAL', charge_code: 'OTHC', charge_name: 'Origin Terminal Handling Charge', calculation_basis: 'PER_CONTAINER', quantity: 2, unit_price: 180.0, cost_amount: 140.0, currency: body.currency || 'USD', total_amount: 360.0 },
        { id: 3, charge_category: 'DESTINATION_TERMINAL', charge_code: 'DTHC', charge_name: 'Destination Terminal Handling Charge', calculation_basis: 'PER_CONTAINER', quantity: 2, unit_price: 145.0, cost_amount: 110.0, currency: body.currency || 'USD', total_amount: 290.0 },
      ]).map((c, i) => ({
        id: c.id || (i + 1),
        charge_category: c.charge_category || 'FREIGHT',
        charge_code: c.charge_code || 'GEN',
        charge_name: c.charge_name || 'Freight Charge',
        calculation_basis: c.calculation_basis || 'PER_CONTAINER',
        quantity: Number(c.quantity || 1),
        unit_price: Number(c.unit_price || 0),
        cost_amount: Number(c.cost_amount ?? (Number(c.unit_price || 0) * 0.78)),
        currency: c.currency || body.currency || 'USD',
        total_amount: Number(c.total_amount || (Number(c.quantity || 1) * Number(c.unit_price || 0))),
        total_sell: Number(c.total_sell ?? c.total_amount ?? (Number(c.quantity || 1) * Number(c.unit_price || 0))),
        is_optional: Boolean(c.is_optional),
        notes: c.notes || '',
      }));

      const subtotal = body.subtotal !== undefined
        ? Number(body.subtotal)
        : charges.reduce((acc, c) => acc + c.total_amount, 0);
      const surcharges = Number(body.surcharges || 0);
      const taxes = Number(body.taxes || 0);
      const totalAmount = Number((subtotal + surcharges + taxes).toFixed(2));
      const totalCost = Number(charges.reduce((acc, c) => acc + (c.cost_amount * c.quantity), 0).toFixed(2));
      const grossProfit = Number((totalAmount - totalCost).toFixed(2));
      const grossMarginPct = totalAmount > 0 ? Number(((grossProfit / totalAmount) * 100).toFixed(2)) : 0;

      const newQuote = {
        id: nextId,
        org_id: 1,
        quotation_number: quoteNum,
        quote_number: quoteNum,
        rfq_id: body.rfq_id || 101,
        rfq_number: body.rfq_number || 'RFQ-2026-DEV-001',
        customer_id: body.customer_id || 101,
        customer_name: body.customer_name || 'Apex Global Logistics Corp',
        origin: body.origin || 'Nhava Sheva (INNSA)',
        origin_code: body.origin_code || 'INNSA',
        destination: body.destination || 'Rotterdam (NLRTM)',
        destination_code: body.destination_code || 'NLRTM',
        service_type: body.service_type || '',
        transport_mode: body.transport_mode || 'Ocean FCL',
        carrier_name: body.carrier_name || '',
        carrier_scac: body.carrier_scac || '',
        currency: body.currency || 'USD',
        subtotal,
        surcharges,
        taxes,
        total_amount: totalAmount,
        total_cost: totalCost,
        gross_profit: grossProfit,
        gross_margin_pct: grossMarginPct,
        valid_from: body.valid_from || new Date().toISOString().split('T')[0],
        valid_until: body.valid_until || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
        payment_terms: body.payment_terms || 'PREPAID',
        commercial_terms: body.commercial_terms || 'Standard Forwarder Terms & Conditions. Detention/Demurrage per carrier tariff.',
        customer_notes: body.customer_notes || 'All rates subject to standard bunker and currency adjustment factors.',
        internal_notes: body.internal_notes || '',
        status: body.status || 'DRAFT',
        conversion_status: 'NOT_CONVERTED',
        charges,
        created_by: 'Varun Kanade',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      quotationsStore.unshift(newQuote);
      saveStore(QUOTATIONS_STORE_KEY, quotationsStore);
      return { success: true, data: newQuote, quotation: newQuote, ...newQuote };
    }

    const queryParams = new URLSearchParams(path.includes('?') ? path.split('?')[1] : '');
    const statusParam = queryParams.get('status');
    const searchParam = queryParams.get('search');
    const validityParam = queryParams.get('validity');
    const pageParam = Math.max(1, parseInt(queryParams.get('page') || '1', 10));
    const limitParam = Math.max(1, parseInt(queryParams.get('limit') || '10', 10));

    let filtered = [...quotationsStore];

    if (statusParam && statusParam !== 'ALL') {
      filtered = filtered.filter((q) => matchesQuotationStatus(q, statusParam));
    }

    if (searchParam) {
      const s = searchParam.toLowerCase();
      filtered = filtered.filter(
        (q) =>
          [q.quotation_number, q.customer_name, q.rfq_number, q.origin, q.origin_code,
            q.destination, q.destination_code, q.transport_mode]
            .some((v) => String(v || '').toLowerCase().includes(s))
      );
    }

    if (validityParam && validityParam !== 'ALL') {
      const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const today = day(new Date());
      const inWeek = day(new Date(Date.now() + 7 * 86400000));
      const until = (q) => String(q.valid_until || '').slice(0, 10);
      if (validityParam === 'EXPIRED') {
        filtered = filtered.filter((q) => q.valid_until && until(q) < today);
      } else if (validityParam === 'VALID') {
        filtered = filtered.filter((q) => q.valid_until && until(q) >= today);
      } else if (validityParam === 'EXPIRING_SOON') {
        filtered = filtered.filter((q) => q.valid_until && until(q) >= today && until(q) <= inWeek);
      }
    }

    const startIndex = (pageParam - 1) * limitParam;
    const paginated = filtered.slice(startIndex, startIndex + limitParam);

    return {
      success: true,
      data: {
        quotations: paginated,
        total: filtered.length,
        page: pageParam,
        limit: limitParam,
        total_pages: Math.ceil(filtered.length / limitParam) || 1,
      },
      quotations: paginated,
      total: filtered.length,
    };
  }

  if (cleanPath.startsWith('/api/v1/quotations/')) {
    const parts = cleanPath.split('/');
    const quoteId = parseInt(parts[4], 10);
    const subRoute = parts[5];
    const qIdx = quotationsStore.findIndex((q) => q.id === quoteId || String(q.id) === String(parts[4]));
    const quote = qIdx !== -1 ? quotationsStore[qIdx] : null;
    if (!quote && parts[4] !== 'templates' && parts[4] !== 'analytics') {
      return { success: false, status: 404, error: 'Quotation not found' };
    }

    if (subRoute === 'pdf') {
      return buildQuotationPdfBlob(quote);
    }

    if ((subRoute === 'pricing' || subRoute === 'charges') && method === 'GET') {
      // Same shape as the server: charge lines plus a summary by category.
      const CATEGORY = { FREIGHT: 'FREIGHT', SURCHARGE: 'SURCHARGE', ORIGIN: 'ORIGIN', DESTINATION: 'DESTINATION', DOCS: 'DOCUMENTATION', DOCUMENTATION: 'DOCUMENTATION', CUSTOMS: 'CUSTOMS', INSURANCE: 'INSURANCE' };
      const lines = quote.charge_items || quote.charges || [];
      const sellTotal = lines.reduce((acc, c) => acc + Number(c.total_sell ?? c.amount ?? 0), 0);
      const costRatio = sellTotal > 0 && quote.total_cost ? quote.total_cost / sellTotal : 0;
      const items = lines.map((c, i) => {
        const sell = Number(c.total_sell ?? c.amount ?? 0);
        const category = c.charge_category || CATEGORY[String(c.charge_type || '').toUpperCase()] || 'OTHER';
        return {
          id: c.id ?? i + 1,
          charge_code: c.charge_code || category.slice(0, 3),
          charge_name: c.charge_name,
          charge_category: category,
          calculation_basis: c.calculation_basis || 'FLAT',
          quantity: c.quantity ?? 1,
          unit_price: c.unit_price ?? sell,
          cost_amount: c.cost_amount ?? Math.round(sell * costRatio * 100) / 100,
          total_cost: c.total_cost ?? Math.round(sell * costRatio * 100) / 100,
          total_sell: sell,
          sell_amount: sell,
          currency: c.currency || quote.currency,
          discount_amount: 0,
          tax_amount: 0,
          is_optional: Boolean(c.is_optional),
          notes: c.notes || '',
        };
      });
      const byCat = (cat) => items.filter((it) => it.charge_category === cat).reduce((a, it) => a + it.total_sell, 0);
      const totalCost = items.reduce((a, it) => a + it.total_cost, 0);
      const total = quote.total_amount ?? sellTotal;
      return {
        success: true,
        data: {
          quotation_id: quote.id,
          currency: quote.currency,
          charge_items: items,
          summary: {
            currency: quote.currency,
            freight_amount: byCat('FREIGHT'),
            origin_charges: byCat('ORIGIN'),
            destination_charges: byCat('DESTINATION'),
            surcharges: byCat('SURCHARGE'),
            documentation_charges: byCat('DOCUMENTATION'),
            customs_charges: byCat('CUSTOMS'),
            insurance_charges: byCat('INSURANCE'),
            other_charges: byCat('OTHER'),
            discounts: 0,
            subtotal: quote.subtotal ?? sellTotal,
            taxes: quote.taxes ?? 0,
            total_amount: total,
            total_cost: totalCost,
            gross_profit: total - totalCost,
            gross_margin_percentage: total > 0 ? ((total - totalCost) / total) * 100 : 0,
          },
        },
      };
    }

    // Status changes, following the server's allowed transitions.
    const QUOTE_STEPS = {
      'submit-review':   { to: 'READY_FOR_REVIEW',  from: ['DRAFT', 'CHANGES_REQUESTED'] },
      approve:           { to: 'APPROVED',          from: ['READY_FOR_REVIEW', 'PENDING_APPROVAL'] },
      'request-changes': { to: 'CHANGES_REQUESTED', from: ['READY_FOR_REVIEW', 'PENDING_APPROVAL'], reason: 'changes_requested_reason' },
      send:              { to: 'SENT',              from: ['APPROVED', 'READY_FOR_REVIEW', 'PENDING_APPROVAL'] },
      accept:            { to: 'ACCEPTED',          from: ['SENT', 'VIEWED'] },
      decline:           { to: 'DECLINED',          from: ['SENT', 'VIEWED'], reason: 'declined_reason' },
      cancel:            { to: 'CANCELLED',         from: ['DRAFT', 'READY_FOR_REVIEW', 'PENDING_APPROVAL', 'CHANGES_REQUESTED', 'APPROVED', 'SENT', 'VIEWED'], reason: 'cancelled_reason' },
    };
    const step = QUOTE_STEPS[subRoute];
    if (step && method === 'POST') {
      let body = {};
      try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {}; } catch {}
      if (!step.from.includes(quote.status)) {
        return { success: false, status: 400, error: `A quotation that is ${String(quote.status).toLowerCase().replace(/_/g, ' ')} can't be changed this way.` };
      }
      if (step.reason && !String(body.reason || '').trim()) {
        return { success: false, status: 400, error: 'Please give a reason.' };
      }
      const nowIso = new Date().toISOString();
      quote.status = step.to;
      quote.updated_at = nowIso;
      if (step.reason) quote[step.reason] = String(body.reason).trim();
      if (step.to === 'SENT') { quote.sent_at = nowIso; quote.sent_by = 'You'; }
      if (step.to === 'ACCEPTED') quote.accepted_at = nowIso;
      if (step.to === 'DECLINED') quote.declined_at = nowIso;
      if (step.to === 'CANCELLED') { quote.cancelled_at = nowIso; quote.cancelled_by = 'You'; }
      if (step.to === 'APPROVED') quote.approved_at = nowIso;
      quote.activity = [
        { id: Date.now(), activity_type: `QUOTATION_${step.to}`, description: `Quotation ${quote.quotation_number} is now ${step.to.toLowerCase().replace(/_/g, ' ')}.`, actor: 'You', created_at: nowIso },
        ...(quote.activity || []),
      ];
      quotationsStore[qIdx] = quote;
      saveStore(QUOTATIONS_STORE_KEY, quotationsStore);
      return { success: true, data: { quotation: quote }, quotation: quote };
    }

    // Conversion Readiness Preview (GET /api/v1/quotations/:id/conversion-preview)
    if (subRoute === 'conversion-preview') {
      const canConvert = quote.status === 'ACCEPTED' && quote.conversion_status !== 'CONVERTED';
      return {
        success: true,
        data: {
          quotation_id: quote.id,
          can_convert: canConvert,
          conversion_status: quote.conversion_status || 'NOT_CONVERTED',
          ready_status: canConvert ? 'READY' : (quote.conversion_status === 'CONVERTED' ? 'ALREADY_CONVERTED' : 'REQUIRES_ACCEPTANCE'),
          quotation: quote,
          customer_name: quote.customer_name,
          origin: quote.origin,
          destination: quote.destination,
          carrier_name: quote.carrier_name || 'Maersk Line',
          total_amount: quote.total_amount,
          currency: quote.currency || 'USD',
          blocking_reasons: canConvert ? [] : (quote.status !== 'ACCEPTED' ? [`Quotation must be in ACCEPTED status (current: ${quote.status})`] : ['Quotation already converted to booking']),
        },
      };
    }

    // Convert Quotation to Booking (POST /api/v1/quotations/:id/convert-to-booking)
    if (subRoute === 'convert-to-booking' && method === 'POST') {
      let body = {};
      try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {}; } catch {}

      // 1. Idempotency Check
      if (quote.converted_booking_id || quote.conversion_status === 'CONVERTED') {
        const existingBooking = bookingsStore.find((b) => b.id === quote.converted_booking_id || b.quote_id === quote.id);
        const existingShipment = quote.converted_shipment_id ? shipmentsStore.find((s) => s.id === quote.converted_shipment_id) : null;
        if (existingBooking) {
          return {
            success: true,
            already_converted: true,
            data: {
              booking: existingBooking,
              shipment: existingShipment,
              quotation: quote,
              already_converted: true,
              message: `Quotation already converted to Booking ${existingBooking.booking_number}`,
            },
            booking: existingBooking,
            shipment: existingShipment,
            quotation: quote,
          };
        }
      }

      // 2. Acceptance Validation
      if (quote.status !== 'ACCEPTED') {
        return {
          success: false,
          error: `Quotation must be in ACCEPTED status to convert (current status: ${quote.status})`,
        };
      }

      // 3. Create Operational Booking
      const nextBookingId = bookingsStore.length > 0 ? Math.max(...bookingsStore.map((b) => Number(b.id) || 0)) + 1 : 201;
      const bkgNum = body.booking_number ? body.booking_number.trim() : `BK-2026-DEV-${String(nextBookingId).padStart(3, '0')}`;
      const carrierName = body.carrier_name || quote.carrier_name || 'Maersk Line';
      const carrierScac = body.carrier_scac || quote.carrier_scac || 'MAEU';
      const vesselName = body.vessel_name || 'MAERSK MC-KINNEY MOLLER';
      const voyageNumber = body.voyage_number || '2609E';
      const etd = body.etd ? new Date(body.etd).toISOString() : new Date(Date.now() + 5 * 86400000).toISOString();
      const eta = body.eta ? new Date(body.eta).toISOString() : new Date(Date.now() + 22 * 86400000).toISOString();
      const containerCount = body.container_count || quote.container_count || 2;

      const newBooking = {
        id: nextBookingId,
        org_id: 1,
        booking_number: bkgNum,
        bookingNumber: bkgNum,
        rfq_id: quote.rfq_id,
        rfq_number: quote.rfq_number,
        quote_id: quote.id,
        quote_number: quote.quotation_number,
        source_quotation_id: quote.id,
        source_quote_number: quote.quotation_number,
        customer_id: quote.customer_id,
        customer_name: quote.customer_name,
        carrier_name: carrierName,
        carrier_scac: carrierScac,
        carrier_booking_reference: `CAR-MOCK-${Date.now().toString().slice(-6)}`,
        carrier_booking_status: 'CONFIRMED',
        status: 'CONFIRMED',
        origin_port: quote.origin,
        destination_port: quote.destination,
        vessel_name: vesselName,
        voyage_number: voyageNumber,
        etd,
        eta,
        quote_sell_price: quote.total_amount,
        quote_buy_price: quote.total_cost || Math.round(quote.total_amount * 0.78),
        container_count: containerCount,
        cargo_summary: body.cargo_summary || `Commercial Containerized Cargo — Quote ${quote.quotation_number}`,
        special_instructions: body.special_instructions || `Commercial Terms: ${quote.commercial_terms || 'Standard'}. Payment: ${quote.payment_terms || 'PREPAID'}.`,
        commercial_handover_status: 'COMPLETED',
        commercial_snapshot_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      // 4. Optionally Create Shipment Immediately (Standard Forwarder Handover)
      let createdShipment = null;
      if (body.create_shipment_immediately !== false) {
        const nextShipmentId = shipmentsStore.length > 0 ? Math.max(...shipmentsStore.map((s) => Number(s.id) || 0)) + 1 : 101;
        const shpNum = `SH-2026-DEV-${String(nextShipmentId).padStart(3, '0')}`;
        const containerList = ['MSKU9082341', 'MSKU9082342'].slice(0, containerCount);
        if (containerList.length === 0) containerList.push('MSKU9082341');

        createdShipment = {
          id: nextShipmentId,
          org_id: 1,
          shipment_number: shpNum,
          shipmentNumber: shpNum,
          booking_id: newBooking.id,
          booking_number: newBooking.booking_number,
          source_booking_id: newBooking.id,
          source_quotation_id: quote.id,
          source_quote_number: quote.quotation_number,
          rfq_id: quote.rfq_id,
          rfq_number: quote.rfq_number,
          customer_id: quote.customer_id,
          customer_name: quote.customer_name,
          origin: quote.origin,
          destination: quote.destination,
          carrier: carrierName,
          carrier_name: carrierName,
          carrier_scac: carrierScac,
          vessel_name: vesselName,
          voyage_number: voyageNumber,
          etd,
          eta,
          status: 'BOOKED',
          tracking_state: 'ON_TRACK',
          closure_status: 'ACTIVE',
          container_numbers: containerList,
          cargo_summary: newBooking.cargo_summary,
          milestones: [
            { id: 1, milestone_code: 'BOOKED', name: 'Booking Confirmed with Carrier', description: 'Carrier space confirmed', status: 'COMPLETED', location: quote.origin, planned_date: new Date().toISOString(), actual_date: new Date().toISOString(), timestamp: new Date().toISOString() },
            { id: 2, milestone_code: 'DEPARTED', name: 'Origin Port Departure (Loaded)', description: 'Vessel departure from origin', status: 'PLANNED', location: quote.origin, planned_date: etd, actual_date: null, timestamp: etd },
            { id: 3, milestone_code: 'IN_TRANSIT', name: 'Ocean Transit (Red Sea / Suez Corridor)', description: 'Vessel in ocean transit corridor', status: 'PLANNED', location: 'At Sea', planned_date: new Date(Date.now() + 8 * 86400000).toISOString(), actual_date: null, timestamp: new Date(Date.now() + 8 * 86400000).toISOString() },
            { id: 4, milestone_code: 'ARRIVED', name: 'Vessel Arrival at Destination Port', description: 'Vessel arrival at destination berth', status: 'PLANNED', location: quote.destination, planned_date: eta, actual_date: null, timestamp: eta },
            { id: 5, milestone_code: 'DELIVERED', name: 'Customs Clearance & Final Delivery', description: 'Delivery of cargo to consignee facility', status: 'PLANNED', location: quote.destination, planned_date: new Date(new Date(eta).getTime() + 2 * 86400000).toISOString(), actual_date: null, timestamp: new Date(new Date(eta).getTime() + 2 * 86400000).toISOString() },
          ],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        newBooking.shipment_id = createdShipment.id;
        newBooking.shipment_number = createdShipment.shipment_number;
        quote.converted_shipment_id = createdShipment.id;

        shipmentsStore = [createdShipment, ...shipmentsStore];
        saveStore('shipments_v3', shipmentsStore);
      }

      // 5. Update Quotation Conversion Status
      quote.converted_booking_id = newBooking.id;
      quote.conversion_status = 'CONVERTED';
      quote.status = 'CONVERTED';
      quote.converted_at = new Date().toISOString();
      quote.converted_by = 'Varun Kanade';
      quote.conversion_notes = `Successfully converted to operational booking ${newBooking.booking_number}.`;
      quote.updated_at = new Date().toISOString();

      if (qIdx !== -1) quotationsStore[qIdx] = quote;
      bookingsStore = [newBooking, ...bookingsStore];

      saveStore(QUOTATIONS_STORE_KEY, quotationsStore);
      saveStore('bookings_v2', bookingsStore);

      return {
        success: true,
        data: {
          booking: newBooking,
          shipment: createdShipment,
          quotation: quote,
        },
        booking: newBooking,
        shipment: createdShipment,
        quotation: quote,
      };
    }

    // Update Quotation (PUT /api/v1/quotations/:id)
    if (method === 'PUT' || method === 'PATCH') {
      let body = {};
      try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {}; } catch {}

      quote.notes = body.notes !== undefined ? body.notes : quote.notes;
      quote.commercial_terms = body.commercial_terms !== undefined ? body.commercial_terms : quote.commercial_terms;
      quote.payment_terms = body.payment_terms !== undefined ? body.payment_terms : quote.payment_terms;
      quote.valid_until = body.valid_until !== undefined ? body.valid_until : quote.valid_until;
      quote.updated_at = new Date().toISOString();

      if (qIdx !== -1) quotationsStore[qIdx] = quote;
      saveStore(QUOTATIONS_STORE_KEY, quotationsStore);

      return { success: true, data: quote, quotation: quote };
    }

    return {
      success: true,
      data: quote,
      ...quote,
    };
  }

  // ── Bookings Endpoints ──────────────────────────────────────────────────────
  if (cleanPath.startsWith('/api/v1/bookings')) {
    // 1. Eligible RFQs for Booking Modal
    if (cleanPath === '/api/v1/bookings/eligible-rfqs') {
      // Same shape and rule as the server: only RFQs whose quote the customer approved and
      // that are not booked yet; nothing filled in that the records do not hold.
      const booked = new Set(bookingsStore.filter((bk) => ['CONFIRMED', 'COMPLETED'].includes(bk.status)).map((bk) => bk.rfq_id));
      const eligible = rfqsStore.flatMap((r) => {
        const q = quotationsStore.find((quote) => (quote.rfq_id === r.id || quote.rfq_number === r.rfq_number) && ['APPROVED', 'ACCEPTED', 'WON'].includes(quote.status));
        if (!q || booked.has(r.id)) return [];
        const items = Array.isArray(r.items) ? r.items : [];
        const sum = (k) => items.reduce((t, it) => t + (Number(it[k]) || 0), 0);
        return [{
          rfq_id: r.id,
          rfq_number: r.rfq_number,
          customer_id: r.customer_id,
          customer_name: r.customer_name || '',
          origin_port: r.origin_port || r.origin || '',
          destination_port: r.destination_port || r.destination || '',
          approved_quote_id: q.id,
          quote_reference: q.quote_number || q.reference || '',
          carrier_name: q.carrier_name || '',
          carrier_scac: q.carrier_scac || '',
          currency: q.currency || 'USD',
          sell_price: Number(q.total_amount ?? q.total_sell ?? 0),
          buy_price: Number(q.total_buy ?? q.buy_price ?? 0),
          cargo_description: items[0]?.description || r.cargo_description || '',
          package_count: sum('quantity') || items.length,
          total_weight_kg: sum('weight_kg'),
          total_volume_cbm: sum('volume_cbm'),
          target_date: r.target_date,
          items_count: items.length,
        }];
      });
      return {
        success: true,
        data: eligible,
        items: eligible,
      };
    }

    // 2. Bookings List with Search, Filter & KPIs
    if (cleanPath === '/api/v1/bookings' || cleanPath === '/api/v1/bookings/') {
      const queryStr = path.includes('?') ? path.split('?')[1] : '';
      const params = new URLSearchParams(queryStr);
      const statusParam = params.get('status');
      const carrierParam = params.get('carrier');
      const searchParam = (params.get('search') || '').toLowerCase().trim();

      let filtered = [...bookingsStore];

      if (statusParam && statusParam !== 'ALL') {
        filtered = filtered.filter((b) => matchesBookingFilter(b, statusParam));
      }

      if (carrierParam) {
        filtered = filtered.filter((b) => b.carrier_name === carrierParam || b.carrier_scac === carrierParam);
      }

      if (searchParam) {
        filtered = filtered.filter((b) =>
          (b.booking_number || '').toLowerCase().includes(searchParam) ||
          (b.rfq_number || '').toLowerCase().includes(searchParam) ||
          (b.customer_name || '').toLowerCase().includes(searchParam) ||
          (b.carrier_name || '').toLowerCase().includes(searchParam) ||
          (b.vessel_name || '').toLowerCase().includes(searchParam) ||
          (b.origin_port || '').toLowerCase().includes(searchParam) ||
          (b.destination_port || '').toLowerCase().includes(searchParam) ||
          (b.voyage_number || '').toLowerCase().includes(searchParam) ||
          (b.carrier_booking_reference || '').toLowerCase().includes(searchParam) ||
          (b.carrier_confirmation_reference || '').toLowerCase().includes(searchParam)
        );
      }

      const carriers = Array.from(new Set(bookingsStore.map((b) => b.carrier_name))).map((name) => {
        const found = bookingsStore.find((b) => b.carrier_name === name);
        return { carrier_name: name, carrier_scac: found?.carrier_scac || '' };
      });

      const pageSize = Math.max(1, Number(params.get('limit')) || 10);
      const pageNum = Math.max(1, Number(params.get('page')) || 1);
      const pageItems = filtered.slice((pageNum - 1) * pageSize, pageNum * pageSize);
      const responsePayload = {
        items: pageItems,
        bookings: pageItems,
        data: pageItems,
        total: filtered.length,
        total_items: filtered.length,
        total_count: filtered.length,
        kpis: bookingKpis(bookingsStore),
        pagination: {
          current_page: pageNum,
          page_size: pageSize,
          total_items: filtered.length,
          total_pages: Math.ceil(filtered.length / pageSize) || 1,
        },
        carriers: carriers,
      };

      return {
        success: true,
        data: responsePayload,
        ...responsePayload,
      };
    }

    const parts = cleanPath.split('/');
    const bookingId = parseInt(parts[4], 10);
    const subAction = parts[5];

    // Status Update (e.g. PATCH /api/v1/bookings/:id/status)
    if (subAction === 'status' && (method === 'PATCH' || method === 'POST' || method === 'PUT')) {
      let body = {};
      try {
        body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
      } catch {}

      const idx = bookingsStore.findIndex((b) => b.id === bookingId);
      if (idx !== -1) {
        bookingsStore[idx] = {
          ...bookingsStore[idx],
          status: body.status || 'CONFIRMED',
          carrier_booking_status: body.status || 'CONFIRMED',
          updated_at: new Date().toISOString(),
        };
        saveStore('bookings_v2', bookingsStore);
        return { success: true, data: bookingsStore[idx], ...bookingsStore[idx] };
      }
    }

    // Convert to Shipment (POST /api/v1/bookings/:id/shipments)
    if (subAction === 'shipments' && method === 'POST') {
      const idx = bookingsStore.findIndex((b) => b.id === bookingId || String(b.id) === String(bookingId));
      const b = idx !== -1 ? bookingsStore[idx] : bookingsStore[0];

      // Idempotency: Return existing shipment if already converted
      if (b && b.shipment_id) {
        const existingShipment = shipmentsStore.find((s) => s.id === b.shipment_id || s.shipment_number === b.shipment_number);
        if (existingShipment) {
          return { success: true, shipment: existingShipment, data: existingShipment, ...existingShipment, already_converted: true };
        }
      }

      const nextShipmentId = shipmentsStore.length > 0 ? Math.max(...shipmentsStore.map((s) => Number(s.id) || 0)) + 1 : 101;
      const newShipmentNumber = b.shipment_number || `SH-2026-DEV-${String(nextShipmentId).padStart(3, '0')}`;
      const containerCount = b.container_count || 2;
      const allocatedContainers = ['MSKU9082341', 'MSKU9082342'].slice(0, containerCount);
      if (allocatedContainers.length === 0) allocatedContainers.push('MSKU9082341');

      const etd = b.etd || new Date(Date.now() + 5 * 86400000).toISOString();
      const eta = b.eta || new Date(Date.now() + 22 * 86400000).toISOString();

      const newShipment = {
        id: nextShipmentId,
        org_id: 1,
        shipment_number: newShipmentNumber,
        shipmentNumber: newShipmentNumber,
        booking_id: bookingId,
        booking_number: b.booking_number,
        source_booking_id: bookingId,
        source_quotation_id: b.source_quotation_id || b.quote_id,
        source_quote_number: b.source_quote_number || b.quote_number,
        rfq_id: b.rfq_id,
        rfq_number: b.rfq_number,
        customer_id: b.customer_id || 101,
        customer_name: b.customer_name || 'Apex Global Logistics Corp',
        origin: b.origin_port || 'Nhava Sheva (INNSA)',
        destination: b.destination_port || 'Rotterdam (NLRTM)',
        carrier: b.carrier_name || 'Maersk Line',
        carrier_name: b.carrier_name || 'Maersk Line',
        carrier_scac: b.carrier_scac || 'MAEU',
        vessel_name: b.vessel_name || 'MAERSK MC-KINNEY MOLLER',
        voyage_number: b.voyage_number || '2609E',
        etd,
        eta,
        status: 'BOOKED',
        tracking_state: 'ON_TRACK',
        closure_status: 'ACTIVE',
        container_numbers: allocatedContainers,
        cargo_summary: b.cargo_summary || 'Commercial Containerized Cargo',
        milestones: [
          { id: 1, milestone_code: 'BOOKED', name: 'Booking Confirmed with Carrier', description: 'Carrier space confirmed', status: 'COMPLETED', location: b.origin_port, planned_date: new Date().toISOString(), actual_date: new Date().toISOString(), timestamp: new Date().toISOString() },
          { id: 2, milestone_code: 'DEPARTED', name: 'Origin Port Departure (Loaded)', description: 'Vessel departure from origin', status: 'PLANNED', location: b.origin_port, planned_date: etd, actual_date: null, timestamp: etd },
          { id: 3, milestone_code: 'IN_TRANSIT', name: 'Ocean Transit (Red Sea / Suez Corridor)', description: 'Vessel in ocean transit corridor', status: 'PLANNED', location: 'At Sea', planned_date: new Date(Date.now() + 8 * 86400000).toISOString(), actual_date: null, timestamp: new Date(Date.now() + 8 * 86400000).toISOString() },
          { id: 4, milestone_code: 'ARRIVED', name: 'Vessel Arrival at Destination Port', description: 'Vessel arrival at destination berth', status: 'PLANNED', location: b.destination_port, planned_date: eta, actual_date: null, timestamp: eta },
          { id: 5, milestone_code: 'DELIVERED', name: 'Customs Clearance & Final Delivery', description: 'Delivery of cargo to consignee facility', status: 'PLANNED', location: b.destination_port, planned_date: new Date(new Date(eta).getTime() + 2 * 86400000).toISOString(), actual_date: null, timestamp: new Date(new Date(eta).getTime() + 2 * 86400000).toISOString() },
        ],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      if (idx !== -1) {
        bookingsStore[idx] = {
          ...bookingsStore[idx],
          status: 'COMPLETED',
          shipment_id: nextShipmentId,
          shipment_number: newShipmentNumber,
          updated_at: new Date().toISOString(),
        };
        saveStore('bookings_v2', bookingsStore);
      }

      shipmentsStore = [newShipment, ...shipmentsStore];
      saveStore('shipments_v3', shipmentsStore);

      return { success: true, shipment: newShipment, data: newShipment, ...newShipment };
    }

    // Live Carrier Book (POST /api/v1/bookings/:id/carrier-book)
    if (subAction === 'carrier-book') {
      const idx = bookingsStore.findIndex((b) => b.id === bookingId);
      if (idx !== -1) {
        bookingsStore[idx] = {
          ...bookingsStore[idx],
          carrier_booking_status: 'CONFIRMED',
          status: 'CONFIRMED',
          carrier_booking_reference: `CAR-${Date.now().toString().slice(-6)}`,
        };
        saveStore('bookings_v2', bookingsStore);
        return { success: true, data: bookingsStore[idx], ...bookingsStore[idx] };
      }
    }

    // Carrier Sync (POST /api/v1/bookings/:id/carrier-sync)
    if (subAction === 'carrier-sync') {
      const idx = bookingsStore.findIndex((b) => b.id === bookingId);
      const b = idx !== -1 ? bookingsStore[idx] : bookingsStore[0];
      return { success: true, data: b, ...b };
    }

    // Carrier Documents (GET /api/v1/bookings/:id/carrier-documents)
    if (subAction === 'carrier-documents') {
      return {
        success: true,
        data: [
          { id: 1, name: 'Ocean Bill of Lading (Draft)', type: 'PDF', size: '240 KB' },
          { id: 2, name: 'Verified Gross Mass (VGM) Certificate', type: 'PDF', size: '120 KB' },
          { id: 3, name: 'Shipping Instructions (SI) Receipt', type: 'PDF', size: '180 KB' },
        ],
      };
    }

    // Single Booking Detail
    const booking = bookingsStore.find((b) => b.id === bookingId || String(b.id) === String(bookingId)) || bookingsStore[0];
    const sourceRfq = rfqsStore.find((r) => r.id === booking.rfq_id || r.rfq_number === booking.rfq_number) || rfqsStore[0];
    const commercialQuote = quotationsStore.find((q) => q.id === booking.quote_id || q.rfq_id === booking.rfq_id) || quotationsStore[0];
    const linkedShipment = booking.shipment_id ? shipmentsStore.find((s) => s.id === booking.shipment_id) : null;

    const detailPayload = {
      booking: booking,
      source_rfq: {
        id: sourceRfq?.id || booking.rfq_id || 101,
        rfq_number: sourceRfq?.rfq_number || booking.rfq_number || 'RFQ-2026-DEV-001',
        customer_id: sourceRfq?.customer_id || booking.customer_id || 101,
        customer_name: sourceRfq?.customer_name || booking.customer_name || 'Apex Global Logistics Corp',
        origin: sourceRfq?.origin || booking.origin_port || 'Nhava Sheva (INNSA)',
        destination: sourceRfq?.destination || booking.destination_port || 'Rotterdam (NLRTM)',
      },
      commercial_quote: commercialQuote ? {
        id: commercialQuote.id || 101,
        quote_reference: commercialQuote.quotation_number || commercialQuote.quote_number || '',
        carrier_name: booking.carrier_name,
        buy_price: Math.round((booking.quote_sell_price || 2850) * 0.78),
        sell_price: booking.quote_sell_price || 2850,
        margin_amount: Math.round((booking.quote_sell_price || 2850) * 0.22),
        margin_percent: 22.0,
        currency: 'USD',
        approved_by: 'Varun Kanade',
      } : null,
      cargo_summary: {
        cargo_type: `${booking.container_count || 2}x40HC FCL`,
        commodity: booking.cargo_summary || sourceRfq?.commodity || 'Automotive Engine Components & Transmission Gears',
        packaging_type: 'Palletized Wooden Crates',
        total_weight_kg: sourceRfq?.weight_kg || 32000,
        total_volume_cbm: sourceRfq?.volume_cbm || 56,
      },
      linked_shipment: linkedShipment ? {
        id: linkedShipment.id,
        status: linkedShipment.status || 'BOOKED',
        container_numbers: ['MSKU8842109', 'MSKU9934120'],
      } : null,
      activity_events: [
        {
          id: 1,
          type: 'BOOKING_CREATED',
          title: 'Booking Created',
          description: `Carrier space booking ${booking.booking_number} initiated.`,
          actor_name: 'Varun Kanade',
          timestamp: booking.created_at || '2026-10-12T09:00:00Z',
        },
        {
          id: 2,
          type: booking.status === 'CONFIRMED' ? 'SPACE_CONFIRMED' : 'BOOKING_REQUESTED',
          title: booking.status === 'CONFIRMED' ? 'Carrier Space Allocation Confirmed' : 'Booking Request Transmitted',
          description: booking.status === 'CONFIRMED'
            ? `${booking.carrier_name} confirmed space allocation on vessel ${booking.vessel_name || 'Vessel'}.`
            : `Booking request sent to ${booking.carrier_name} EDI interface.`,
          actor_name: 'Carrier EDI System',
          timestamp: booking.created_at || '2026-10-14T11:00:00Z',
        },
      ],
      allowed_actions: ['CONFIRM', 'CANCEL', 'HANDOFF_SHIPMENT'],
    };

    return {
      success: true,
      data: detailPayload,
      ...detailPayload,
    };
  }

  // ── Shipments Endpoints ─────────────────────────────────────────────────────
  // A shipment's invoice, made from the customer quotation it was booked from (as the backend does).
  const billMatch = cleanPath.match(/^\/api\/v1\/shipments\/(\d+)\/billing\/invoices\/generate$/);
  if (billMatch && method === 'POST') {
    const shipmentId = Number(billMatch[1]);
    const shp = shipmentsStore.find((s) => s.id === shipmentId);
    const quote = quotationsStore.find((q) => q.status !== 'CANCELLED'
      && (q.converted_shipment_id === shipmentId || (shp?.booking_id && q.converted_booking_id === shp.booking_id)
        || q.id === shp?.source_quotation_id || (shp?.rfq_id && q.rfq_id === shp.rfq_id)));
    const lines = (quote?.charges || quote?.charge_items || [])
      .filter((c) => !c.is_optional && Number(c.total_sell ?? c.sell_amount ?? 0) > 0)
      .map((c) => ({ description: c.charge_name, service_category: c.charge_code || 'CHARGE', quantity: 1, unit_price: Number(c.total_sell ?? c.sell_amount) }));
    if (!shp || !lines.length) {
      return { success: false, status: 400, error: { message: 'this shipment has no accepted quotation to bill from: create the invoice under Finance → Invoices' } };
    }
    return handleMockRequest('/api/v1/invoices', {
      method: 'POST',
      body: JSON.stringify({ shipment_id: shipmentId, shipment_number: shp.shipment_number, customer_id: quote.customer_id, customer_name: quote.customer_name,
        quotation_id: quote.id, quote_number: quote.quotation_number, currency: quote.currency || 'USD', status: 'Draft', line_items: lines }),
    });
  }

  if (cleanPath.startsWith('/api/v1/shipments')) {
    if (cleanPath === '/api/v1/shipments' || cleanPath === '/api/v1/shipments/') {
      // Ensure store has full demo dataset
      if (!shipmentsStore || shipmentsStore.length < DEMO_SHIPMENTS.length) {
        shipmentsStore = [...DEMO_SHIPMENTS];
        saveStore('shipments_v3', shipmentsStore);
      }

      const queryParams = new URLSearchParams(path.includes('?') ? path.split('?')[1] : '');
      const statusParam = queryParams.get('status');
      const searchParam = queryParams.get('search');
      const pageParam = Math.max(1, parseInt(queryParams.get('page') || '1', 10));
      const limitParam = Math.max(1, parseInt(queryParams.get('limit') || '10', 10));

      // Same rules as the backend: status list, carrier, recently updated, card views and search.
      const filtered = shipmentsStore.filter((s) => matchesShipmentQuery(s, {
        status: statusParam,
        search: searchParam,
        carrier: queryParams.get('carrier'),
        updated_within_days: queryParams.get('updated_within_days'),
        view: queryParams.get('view'),
      }));
      const kpis = shipmentKpis(shipmentsStore);

      const startIndex = (pageParam - 1) * limitParam;
      const paginated = filtered.slice(startIndex, startIndex + limitParam);

      const pagination = {
        current_page: pageParam,
        page_size: limitParam,
        total_items: filtered.length,
        total_pages: Math.ceil(filtered.length / limitParam) || 1,
      };

      return {
        success: true,
        data: {
          shipments: paginated,
          total: filtered.length,
          kpis,
          pagination,
        },
        shipments: paginated,
        total: filtered.length,
        kpis,
        pagination,
      };
    }

    if (cleanPath === '/api/v1/shipments/operations-summary') {
      return {
        success: true,
        data: {
          total_active: 24,
          in_transit: 14,
          at_risk: 1,
          delivered: 48,
          critical_exceptions: 2,
          ontime_rate: 94.2,
        },
      };
    }

    const parts = cleanPath.split('/');
    const shipmentId = parseInt(parts[4], 10);
    const subRoute = parts[5];
    const shipment = shipmentsStore.find((s) => s.id === shipmentId);
    if (!shipment) return { success: false, status: 404, error: 'Shipment not found' };

    const defaultMilestones = (shipment.milestones || [
      { id: 1, milestone_code: 'BOOKED', name: 'Booking Confirmed with Carrier', description: 'Carrier booking confirmed', status: 'COMPLETED', location: shipment.origin, planned_date: '2026-10-18T10:00:00Z', actual_date: '2026-10-18T10:00:00Z', timestamp: '2026-10-18T10:00:00Z' },
      { id: 2, milestone_code: 'DEPARTED', name: 'Origin Port Departure (Loaded)', description: 'Vessel departure from origin', status: 'COMPLETED', location: shipment.origin, planned_date: '2026-10-21T10:30:00Z', actual_date: '2026-10-21T10:30:00Z', timestamp: '2026-10-21T10:30:00Z' },
      { id: 3, milestone_code: 'IN_TRANSIT', name: 'Ocean Transit (Red Sea / Suez Corridor)', description: 'Vessel in ocean transit corridor', status: 'COMPLETED', location: 'At Sea', planned_date: '2026-10-22T08:00:00Z', actual_date: '2026-10-22T08:00:00Z', timestamp: '2026-10-22T08:00:00Z' },
      { id: 4, milestone_code: 'ARRIVED', name: 'Vessel Arrival at Destination Port', description: 'Vessel arrival at destination berth', status: 'PLANNED', location: shipment.destination, planned_date: '2026-11-15T18:00:00Z', actual_date: null, timestamp: '2026-11-15T18:00:00Z' },
      { id: 5, milestone_code: 'DELIVERED', name: 'Customs Clearance & Final Delivery', description: 'Delivery of cargo to consignee facility', status: 'PLANNED', location: shipment.destination, planned_date: '2026-11-17T14:00:00Z', actual_date: null, timestamp: '2026-11-17T14:00:00Z' },
    ]).map((m) => ({
      ...m,
      milestone_code: m.milestone_code || m.name?.replace(/\s+/g, '_').toUpperCase() || 'MILESTONE',
      planned_date: m.planned_date || m.timestamp,
      actual_date: m.actual_date || (m.status === 'COMPLETED' ? m.timestamp : null),
    }));
    const defaultExceptions = shipment.exceptions || [];

    if (subRoute === 'tracking') {
      const subSub = parts[6];
      if (subSub === 'position') {
        return {
          success: true,
          data: {
            latitude: 15.20,
            longitude: 58.40,
            recorded_at: '2026-10-23T12:00:00Z',
            speed_knots: 16.8,
            heading_degrees: 250,
            vessel_name: shipment.vessel_name || 'Maersk Mc-Kinney Moller',
            location_name: 'Arabian Sea Corridor',
            data_freshness: 'RECENT',
            tracking_source: 'AIS Satellite',
          },
        };
      }
      if (subSub === 'positions') {
        return {
          success: true,
          data: [
            { latitude: 18.95, longitude: 72.82, timestamp: '2026-10-21T10:30:00Z', speed_knots: 16.4, heading_deg: 260 },
            { latitude: 17.50, longitude: 68.20, timestamp: '2026-10-22T08:00:00Z', speed_knots: 17.1, heading_deg: 255 },
            { latitude: 15.20, longitude: 58.40, timestamp: '2026-10-23T12:00:00Z', speed_knots: 16.8, heading_deg: 250 },
          ],
        };
      }
      if (subSub === 'route') {
        const originStr = typeof shipment.origin === 'string' ? shipment.origin : (shipment.origin_port || 'Nhava Sheva (INNSA)');
        const destStr = typeof shipment.destination === 'string' ? shipment.destination : (shipment.destination_port || 'Rotterdam (NLRTM)');
        const originCode = originStr.match(/\(([A-Z0-9]+)\)/)?.[1] || (originStr.length <= 5 ? originStr : 'INNSA');
        const destCode = destStr.match(/\(([A-Z0-9]+)\)/)?.[1] || (destStr.length <= 5 ? destStr : 'NLRTM');
        return {
          success: true,
          data: {
            origin: originCode,
            destination: destCode,
            origin_coordinates: { name: originStr, latitude: 18.95, longitude: 72.95, code: originCode },
            destination_coordinates: { name: destStr, latitude: 51.92, longitude: 4.47, code: destCode },
            waypoints: [
              { name: `${originCode} Origin`, latitude: 18.95, longitude: 72.95, sequence: 1, passed: true },
              { name: 'Arabian Sea Transit', latitude: 15.20, longitude: 58.40, sequence: 2, passed: true },
              { name: 'Gulf of Aden', latitude: 12.50, longitude: 45.00, sequence: 3, passed: true },
              { name: 'Suez Canal Corridor', latitude: 27.80, longitude: 34.20, sequence: 4, passed: false },
              { name: 'Gibraltar Strait', latitude: 35.95, longitude: -5.60, sequence: 5, passed: false },
              { name: `${destCode} Destination`, latitude: 51.92, longitude: 4.47, sequence: 6, passed: false },
            ],
            planned_distance_nm: 6750,
            distance_remaining_nm: 2145,
            transit_duration_days: 16,
          },
        };
      }
      if (subSub === 'events') {
        return {
          success: true,
          data: [
            { id: 1, event_type: 'DEPARTURE', description: 'Vessel sailed from Nhava Sheva (INNSA)', timestamp: '2026-10-21T10:30:00Z' },
            { id: 2, event_type: 'AIS_UPDATE', description: 'AIS position verified in Arabian Sea', timestamp: '2026-10-23T12:00:00Z' },
          ],
        };
      }
      if (subSub === 'alerts') {
        return { success: true, data: [] };
      }
      if (subSub === 'monitoring') {
        // Same fields as the backend's monitoring summary.
        const openExc = (shipment.exceptions || []).filter((e) => e.status === 'OPEN' || e.status === 'ACTIVE');
        return {
          success: true,
          data: {
            shipment_id: shipment.id,
            open_alerts: openExc.length,
            critical_alerts: openExc.filter((e) => e.severity === 'CRITICAL' || e.severity === 'HIGH').length,
            acknowledged_alerts: 0,
            suppressed_alerts: 0,
            resolved_alerts: (shipment.exceptions || []).filter((e) => e.status === 'RESOLVED').length,
            automatic_refresh_enabled: false,
            tracking_provider: 'Sample tracking',
            is_live_tracking: false,
            next_recommended_action: openExc.length ? 'Look at the open problem on this shipment.' : '',
          },
        };
      }
      if (subSub === 'refresh') {
        return {
          success: true,
          data: {
            message: 'This is sample data. Connect carrier tracking to see real updates.',
            success: true,
            used_fallback: false,
          },
        };
      }
      if (subSub === 'refresh-history') {
        return {
          success: true,
          data: [
            { id: 1, refreshed_at: '2026-10-24T08:00:00Z', status: 'SUCCESS', source: 'AIS_EDI' },
          ],
        };
      }
      if (subSub === 'intelligence') {
        // Same shape as the backend, built from this sample shipment's own steps.
        const STEP_LABELS = {
          BOOKED: 'Booking confirmed', GATE_IN: 'Container at origin port', DEPARTED: 'Departed',
          IN_TRANSIT: 'At sea', ARRIVED: 'Arrived at destination port', DELIVERED: 'Delivered',
        };
        const byCode = Object.fromEntries(defaultMilestones.map((m) => [m.milestone_code, m]));
        let currentFound = false;
        const steps = Object.keys(STEP_LABELS).map((code) => {
          const m = byCode[code];
          const done = m?.status === 'COMPLETED' || shipment.status === 'DELIVERED';
          const step = {
            code, label: STEP_LABELS[code], planned_date: m?.planned_date || null, actual_date: done ? m?.actual_date || null : null,
            location: m?.location || '', is_completed: done, state: done ? 'COMPLETED' : 'UPCOMING',
          };
          if (!done && !currentFound) { currentFound = true; step.state = 'CURRENT'; step.is_current = true; }
          return step;
        });
        return {
          success: true,
          data: {
            shipment_id: shipment.id,
            shipment_number: shipment.shipment_number,
            shipment_status: shipment.status,
            tracking_state: shipment.tracking_state,
            progress_percentage: shipment.progress_percentage ?? shipment.progress_pct,
            tracking_source: 'Sample tracking',
            is_live_tracking: false,
            provider_metadata: { provider_name: 'Sample tracking', provider_type: 'DEMO', is_live: false },
            journey: {
              milestones: steps,
              total_milestones: steps.length,
              completed_milestones: steps.filter((x) => x.is_completed).length,
              current_milestone_code: steps.find((x) => x.is_current)?.code || 'DELIVERED',
            },
            schedule: { planned_etd: shipment.etd || null, planned_eta: shipment.eta || null },
            alerts: [],
            events: [],
          },
        };
      }

      return {
        success: true,
        data: {
          shipment_id: shipment.id,
          tracking_state: 'ON_TRACK',
          closure_status: 'ACTIVE',
          progress_percentage: shipment.progress_pct || 65,
          eta: shipment.eta || '2026-11-15T18:00:00Z',
          status: shipment.status || 'IN_TRANSIT',
          carrier_name: shipment.carrier_name,
          vessel_name: shipment.vessel_name,
          tracking_number: shipment.container_numbers?.[0] || 'MSKU9082341',
        },
      };
    }

    // Air waybills and flights, from the shipment's own fields (the real API keeps them in its own table).
    if (subRoute === 'air-details') {
      if (method === 'PUT') {
        let body = {};
        try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {}; } catch { /* keep {} */ }
        shipment.mbl_number = body.mawb || '';
        shipment.hawb = body.hawb || '';
        shipment.air_legs = body.legs || [];
        if (shipment.air_legs[0]?.flight_number) shipment.flight_number = shipment.air_legs[0].flight_number;
        saveStore('shipments_v3', shipmentsStore);
      }
      const legs = shipment.air_legs || (shipment.flight_number ? [{
        flight_number: shipment.flight_number, origin_airport: shipment.origin_port, destination_airport: shipment.destination_port,
        etd: shipment.etd, eta: shipment.eta,
      }] : []);
      return { success: true, data: { mawb: shipment.mbl_number || '', hawb: shipment.hawb || '', legs } };
    }

    if (subRoute === 'exceptions') {
      if (method === 'POST') {
        let body = {};
        try {
          body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
        } catch {}
        const newExc = {
          id: Date.now(),
          shipment_id: shipment.id,
          title: body.title || 'Operational Alert',
          exception_type: body.exception_type || 'OTHER',
          severity: body.severity || 'MEDIUM',
          status: 'OPEN',
          description: body.description || '',
          created_at: new Date().toISOString(),
        };
        shipment.exceptions = [newExc, ...(shipment.exceptions || [])];
        saveStore('shipments_v3', shipmentsStore);
        return { success: true, data: newExc };
      }
      return { success: true, data: defaultExceptions };
    }

    if (subRoute === 'milestones') {
      if (method === 'POST' || method === 'PATCH' || method === 'PUT') {
        let body = {};
        try {
          body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
        } catch {}

        const targetMilestoneCode = (parts[6] || body.milestone_code || body.code || '').toUpperCase();
        if (!shipment.milestones || shipment.milestones.length === 0) {
          shipment.milestones = [...defaultMilestones];
        }

        const mIdx = shipment.milestones.findIndex(
          (m) =>
            (m.milestone_code || '').toUpperCase() === targetMilestoneCode ||
            (m.name || '').toUpperCase().includes(targetMilestoneCode) ||
            String(m.id) === String(parts[6])
        );

        if (mIdx !== -1) {
          const now = new Date().toISOString();
          const targetStatus = body.status || 'COMPLETED';
          const isComplete = targetStatus === 'COMPLETED';

          shipment.milestones[mIdx] = {
            ...shipment.milestones[mIdx],
            ...body,
            status: targetStatus,
            // Strictly distinguish estimated vs actual milestone dates
            actual_date: isComplete ? (body.actual_date || now) : null,
            planned_date: body.planned_date || shipment.milestones[mIdx].planned_date,
            timestamp: isComplete ? (body.actual_date || now) : shipment.milestones[mIdx].timestamp,
          };

          // Update shipment overall operational state based on milestone advancement
          if (targetMilestoneCode === 'DEPARTED' || targetMilestoneCode.includes('DEPART')) {
            shipment.status = 'IN_TRANSIT';
            shipment.tracking_state = 'IN_TRANSIT';
          } else if (targetMilestoneCode === 'ARRIVED' || targetMilestoneCode.includes('ARRIV')) {
            shipment.status = 'ARRIVED';
            shipment.tracking_state = 'ARRIVED';
          } else if (targetMilestoneCode === 'DELIVERED' || targetMilestoneCode.includes('DELIVER')) {
            shipment.status = 'DELIVERED';
            shipment.tracking_state = 'DELIVERED';
            shipment.closure_status = 'READY_FOR_CLOSURE';
          }

          saveStore('shipments_v3', shipmentsStore);
          return { success: true, data: shipment.milestones[mIdx], milestone: shipment.milestones[mIdx] };
        }
      }
      return { success: true, data: shipment.milestones || defaultMilestones };
    }

    if (subRoute === 'documents') {
      if (cleanPath.endsWith('/download')) {
        const parts = cleanPath.split('/');
        const docId = parts[6] || parts[5];
        const doc = documentsStore.find((d) => String(d.id) === String(docId)) || documentsStore[0];
        return buildLogisticsDocumentPdfBlob(doc);
      }
      const parsed = () => {
        try {
          return opts?.body ? (typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body) : {};
        } catch {
          return {};
        }
      };
      const docIdPart = cleanPath.split('/')[6];
      // Edit a document's details: PATCH /api/v1/shipments/:id/documents/:docId
      if ((method === 'PATCH' || method === 'PUT') && docIdPart) {
        const idx = documentsStore.findIndex((d) => String(d.id) === String(docIdPart) && String(d.shipment_id) === String(shipment.id));
        if (idx === -1) return { success: false, status: 404, error: { message: 'Document not found.' } };
        const p = parsed();
        documentsStore[idx] = { ...documentsStore[idx], ...p, title: p.document_name || documentsStore[idx].title, updated_at: new Date().toISOString() };
        saveStore('documents', documentsStore);
        return { success: true, data: documentsStore[idx] };
      }
      if (method === 'POST') {
        // A record without a file (files go through /api/v1/shipment-files).
        const payload = parsed();
        const newDoc = {
          id: Date.now(),
          doc_type: payload.doc_type || payload.type || 'OTHER',
          title: payload.title || payload.document_name || payload.name || 'Shipment document',
          document_name: payload.document_name || payload.title || null,
          category: payload.category || null,
          description: payload.description || null,
          reference_number: payload.reference_number || null,
          file_name: payload.file_name || null,
          status: 'PENDING_VERIFICATION',
          shipment_id: shipment.id,
          shipment_number: shipment.shipment_number,
          customer_id: shipment.customer_id || null,
          customer_name: shipment.customer_name || null,
          uploaded_by: DEMO_USER?.full_name || 'Demo user',
          created_at: new Date().toISOString(),
        };
        documentsStore.push(newDoc);
        saveStore('documents', documentsStore);
        return { success: true, data: newDoc, document: newDoc };
      }
      return {
        success: true,
        data: buildShipmentDocuments(documentsStore.filter((d) => String(d.shipment_id) === String(shipment.id))),
      };
    }

    if (subRoute === 'financials') {
      return {
        success: true,
        data: {
          currency: 'USD',
          total_cost: 2150.0,
          total_revenue: 2850.0,
          margin_pct: 24.56,
          charges: [
            { id: 1, charge_type: 'OCEAN_FREIGHT', amount: 1850.0, currency: 'USD', status: 'INVOICED' },
            { id: 2, charge_type: 'ORIGIN_THC', amount: 150.0, currency: 'USD', status: 'INVOICED' },
            { id: 3, charge_type: 'DESTINATION_THC', amount: 150.0, currency: 'USD', status: 'PENDING' },
          ],
        },
      };
    }

    if (subRoute === 'closure') {
      return {
        success: true,
        data: {
          closure_status: 'ACTIVE',
          eligible: false,
          pending_items: ['Vessel arrival pending', 'Destination customs release pending'],
        },
      };
    }

    if (subRoute === 'operations-automation') {
      return {
        success: true,
        data: {
          overview: { status: 'OPTIMAL', risks: 0, automated_actions_count: 5 },
          recommendations: [],
          drafts: [],
        },
      };
    }

    // Default single shipment response with full payload
    const detailPayload = {
      shipment: shipment,
      milestones: defaultMilestones,
      exceptions: defaultExceptions,
      ...shipment,
    };
    return {
      success: true,
      data: detailPayload,
      ...detailPayload,
    };
  }

  // ── Customers Endpoints ─────────────────────────────────────────────────────
  // The New RFQ form lists customers from /companies.
  if ((cleanPath === '/api/v1/companies' || cleanPath === '/api/v1/companies/') && method === 'GET') {
    return { success: true, data: customersStore };
  }

  if (cleanPath.startsWith('/api/v1/customers')) {
    if ((cleanPath === '/api/v1/customers' || cleanPath === '/api/v1/customers/') && method === 'GET') {
      const q = Object.fromEntries(new URLSearchParams(path.split('?')[1] || ''));
      const withHealth = customersStore.map((c) => ({
        ...c,
        health_status: c.health_status || (c.health_score ? healthStatusFromScore(c.health_score) : ''),
      }));
      return { success: true, data: listCustomers(withHealth, q) };
    }

    if (cleanPath === '/api/v1/customers/kpis') {
      const withContracts = new Set(
        contractsStore.filter((c) => String(c.status || '').toUpperCase() === 'ACTIVE' && c.customer_id).map((c) => String(c.customer_id))
      ).size;
      return { success: true, data: customerKpis(customersStore, { withActiveContracts: withContracts }) };
    }

    const parts = cleanPath.split('/');
    const customerId = parseInt(parts[4], 10);
    const subRoute = parts[5];
    const customer = customersStore.find((c) => c.id === customerId || String(c.id) === String(parts[4]));
    if (!customer && /^\d+$/.test(parts[4] || '')) {
      return { success: false, status: 404, error: { message: 'Customer not found' } };
    }

    const matchCustomer = (item) => {
      if (!item) return false;
      if (item.customer_id === customerId || String(item.customer_id) === String(customerId)) return true;
      if (customer && item.customer_name && (
        item.customer_name.toLowerCase() === (customer.name || '').toLowerCase() ||
        item.customer_name.toLowerCase() === (customer.company_name || '').toLowerCase()
      )) return true;
      return false;
    };

    const custContracts = contractsStore.filter((c) => matchCustomer(c));
    const custShipments = shipmentsStore.filter((s) => matchCustomer(s));
    const custBookings = bookingsStore.filter((b) => matchCustomer(b));
    const custRfqs = rfqsStore.filter((r) => matchCustomer(r));
    const custQuotes = quotationsStore.filter((q) => matchCustomer(q));

    // Only this customer's own records (no borrowing from another customer).
    const resolvedRfqs = custRfqs;
    const resolvedQuotes = custQuotes;

    // Timeline built from this customer's own records, newest first.
    const ownTimeline = () => [
      ...resolvedRfqs.map((r) => ({ id: `rfq-${r.id}`, event_type: 'RFQ_RECEIVED', title: `RFQ ${r.rfq_number || r.id} received`, description: [r.origin, r.destination].filter(Boolean).join(' → '), created_at: r.created_at })),
      ...resolvedQuotes.map((q) => ({ id: `qt-${q.id}`, event_type: 'QUOTATION', title: `Quotation ${q.quotation_number || q.id} (${String(q.status || '').toLowerCase()})`, description: '', created_at: q.created_at })),
      ...custShipments.map((sh) => ({ id: `sh-${sh.id}`, event_type: 'SHIPMENT', title: `Shipment ${sh.shipment_number || sh.id} (${String(sh.status || '').toLowerCase()})`, description: '', created_at: sh.created_at })),
      { id: 'created', event_type: 'ACCOUNT_CREATED', title: 'Customer account created', description: '', created_at: customer.created_at },
    ].filter((e) => e.created_at).sort((x, y) => new Date(y.created_at) - new Date(x.created_at));

    if (subRoute === 'dashboard') {
      const amount = (q) => Number(q.total_amount || q.total_value || 0);
      const qs = (q) => String(q.status || '').toUpperCase();
      const activeContracts = custContracts.filter((c) => String(c.status || '').toUpperCase() === 'ACTIVE');
      const kpisData = {
        total_rfqs: resolvedRfqs.length,
        active_rfqs: resolvedRfqs.filter((r) => !/WON|LOST|CLOSED|CANCEL/.test(String(r.stage || r.status || '').toUpperCase())).length,
        total_quotations: resolvedQuotes.length,
        open_quotations: resolvedQuotes.filter((q) => ['DRAFT', 'READY_FOR_REVIEW', 'APPROVED', 'SENT'].includes(qs(q))).length,
        accepted_quotations: resolvedQuotes.filter((q) => qs(q) === 'ACCEPTED').length,
        active_bookings: custBookings.filter((b) => !/CANCEL|REJECT/.test(String(b.status || '').toUpperCase())).length,
        active_shipments: custShipments.filter((s) => !/DELIVERED|CLOSED|CANCEL/.test(String(s.status || '').toUpperCase())).length,
        active_contracts: activeContracts.length,
        accepted_value: resolvedQuotes.filter((q) => qs(q) === 'ACCEPTED').reduce((acc, q) => acc + amount(q), 0),
        total_quotation_value: resolvedQuotes.reduce((acc, q) => acc + amount(q), 0),
        active_contract_value: activeContracts.reduce((acc, c) => acc + Number(c.total_value || c.contract_value || 0), 0),
      };

      return {
        success: true,
        data: {
          customer: customer,
          health_score: customer.health_score,
          kpis: kpisData,
          recent_rfqs: resolvedRfqs,
          recent_quotations: resolvedQuotes,
          recent_shipments: custShipments,
          recent_contracts: custContracts,
          timeline: ownTimeline(),
        },
        customer: customer,
        kpis: kpisData,
        recent_rfqs: resolvedRfqs,
        recent_quotations: resolvedQuotes,
        recent_shipments: custShipments,
        recent_contracts: custContracts,
      };
    }

    if (subRoute === 'rfqs') {
      const list = resolvedRfqs;
      return { success: true, data: list, rfqs: list };
    }

    if (subRoute === 'quotations') {
      const list = resolvedQuotes;
      return { success: true, data: list, quotations: list };
    }

    if (subRoute === 'bookings') {
      const list = custBookings;
      return { success: true, data: list, bookings: list };
    }

    if (subRoute === 'shipments') {
      const list = custShipments;
      return { success: true, data: list, shipments: list };
    }

    if (subRoute === 'contracts') {
      return { success: true, data: custContracts, contracts: custContracts };
    }

    if (subRoute === 'timeline' || subRoute === 'activity') {
      return { success: true, data: ownTimeline() };
    }

    if (subRoute === 'financial-profile') {
      return {
        success: true,
        data: {
          customer_id: customer.id,
          currency: customer.currency || 'USD',
          payment_terms: customer.payment_terms || null,
          credit_limit: Number(customer.credit_limit || 0),
          credit_status: customer.credit_status || 'GOOD_STANDING',
        },
      };
    }

    if (subRoute === 'commercial-metrics') {
      const amount = (q) => Number(q.total_amount || q.total_value || 0);
      const st = (q) => String(q.status || '').toUpperCase();
      const accepted = resolvedQuotes.filter((q) => st(q) === 'ACCEPTED');
      const decided = resolvedQuotes.filter((q) => ['ACCEPTED', 'REJECTED', 'DECLINED', 'EXPIRED'].includes(st(q)));
      const activeContracts = custContracts.filter((c) => String(c.status || '').toUpperCase() === 'ACTIVE');
      return {
        success: true,
        data: {
          total_quotation_value: resolvedQuotes.reduce((n, q) => n + amount(q), 0),
          open_quotation_value: resolvedQuotes.filter((q) => ['DRAFT', 'READY_FOR_REVIEW', 'APPROVED', 'SENT'].includes(st(q))).reduce((n, q) => n + amount(q), 0),
          accepted_quotation_value: accepted.reduce((n, q) => n + amount(q), 0),
          expired_quotation_value: resolvedQuotes.filter((q) => st(q) === 'EXPIRED').reduce((n, q) => n + amount(q), 0),
          active_contract_value: activeContracts.reduce((n, c) => n + Number(c.total_value || c.contract_value || 0), 0),
          expiring_contract_value: 0,
          total_rfqs: resolvedRfqs.length,
          total_quotations: resolvedQuotes.length,
          accepted_quotations: accepted.length,
          quote_conversion_rate: decided.length ? Math.round((accepted.length / decided.length) * 100) : 0,
        },
      };
    }

    if (subRoute === 'account-ownership' || subRoute === 'ownership') {
      return { success: true, data: { customer_id: customer.id, primary_owner_id: customer.account_owner_id || null, primary_owner_name: customer.account_owner_name || '' } };
    }

    if (subRoute === 'contacts') {
      return { success: true, data: customer.contacts || [] };
    }

    if (subRoute === 'addresses') {
      return { success: true, data: customer.addresses || [] };
    }

    return {
      success: true,
      data: customer,
      customer: customer,
      ...customer,
    };
  }

  // ── Leads Endpoints ─────────────────────────────────────────────────────────
  if (cleanPath === '/api/v1/leads' || cleanPath === '/api/v1/leads/') {
    if (method === 'POST') {
      let body = {};
      try {
        body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
      } catch {}
      const newId = leadsStore.length > 0 ? Math.max(...leadsStore.map((l) => l.id)) + 1 : 201;
      const newLead = {
        id: newId,
        company_name: body.company_name || 'New Enterprise Shipper',
        contact_name: body.contact_name || 'Commercial Director',
        email: body.email || 'inbound@shipper-logistics.com',
        phone: body.phone || '+91 98000 55443',
        status: 'NEW',
        source: body.source || null,
        ai_score: Math.floor(Math.random() * 15) + 82,
        notes: body.notes || 'Inbound sales lead captured for freight operations and lane pricing.',
        location: body.location || 'Mumbai, India',
        assigned_to: body.assigned_to || 1,
        assigned_to_name: 'Varun Kanade',
        tags: Array.isArray(body.tags) ? body.tags : ['PRIORITY', 'OCEAN_FCL'],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      leadsStore = [newLead, ...leadsStore];
      saveStore('leads', leadsStore);

      // Dynamically add to Mission Control recent activity
      if (DEMO_MISSION_CONTROL?.recent_activity) {
        DEMO_MISSION_CONTROL.recent_activity.unshift({
          id: Date.now(),
          timestamp: new Date().toISOString(),
          title: `New Lead Created: ${newLead.company_name}`,
          description: `${newLead.contact_name} added to pipeline (${newLead.source})`,
          actor: 'Varun Kanade',
          type: 'LEAD',
          icon: 'UserCheck',
          color: '#10B981',
        });
      }

      return {
        success: true,
        data: newLead,
        ...newLead,
      };
    }

    // GET /api/v1/leads with query filters
    const queryStr = path.includes('?') ? path.split('?')[1] : '';
    const params = new URLSearchParams(queryStr);
    const statusParam = params.get('status');
    const searchParam = params.get('search');
    const sourceParam = params.get('source');

    let filtered = [...leadsStore];
    if (statusParam && statusParam !== 'ALL') {
      const sp = statusParam.toUpperCase();
      filtered = filtered.filter(
        (l) => l.status === sp || (sp === 'IN_PROGRESS' && l.status === 'CONTACTED')
      );
    }
    if (searchParam) {
      const q = searchParam.toLowerCase();
      filtered = filtered.filter(
        (l) =>
          l.company_name?.toLowerCase().includes(q) ||
          l.contact_name?.toLowerCase().includes(q) ||
          l.email?.toLowerCase().includes(q)
      );
    }
    if (sourceParam) {
      filtered = filtered.filter((l) => l.source === sourceParam);
    }

    return {
      success: true,
      data: filtered,
      leads: filtered,
      total_count: filtered.length,
      total: filtered.length,
      pagination: {
        total: filtered.length,
        limit: 50,
        offset: 0,
      },
    };
  }

  // Single Lead Detail & Subroutes
  if (cleanPath.startsWith('/api/v1/leads/')) {
    const parts = cleanPath.split('/');
    const leadId = parseInt(parts[4], 10);
    const subRoute = parts[5];
    const lead = leadsStore.find((l) => l.id === leadId) || leadsStore[0];

    if (subRoute === 'timeline') {
      return {
        success: true,
        data: [
          { id: 1, action: 'LEAD_CREATED', title: 'Lead Captured', description: `Inbound inquiry via ${lead.source}`, created_at: lead.created_at, actor: 'AI Inbound Agent' },
          { id: 2, action: 'AI_SCORED', title: 'AI Qualification Completed', description: `Lead scored ${lead.ai_score}/100. High conversion probability on key trade lane.`, created_at: lead.created_at, actor: 'Predictive Routing Agent' },
          { id: 3, action: 'ASSIGNED', title: 'Assigned to Sales Lead', description: `Assigned to ${lead.assigned_to_name || 'Varun Kanade'} for rate confirmation`, created_at: lead.updated_at, actor: 'System' },
        ],
      };
    }

    if (subRoute === 'interactions') {
      return {
        success: true,
        data: [
          {
            id: 1,
            lead_id: lead.id,
            direction: 'INBOUND',
            channel: 'EMAIL',
            sender: lead.email,
            subject: `Freight Inquiry - ${lead.company_name}`,
            body: lead.notes || 'Please provide quotation and sailing schedule for our shipment.',
            created_at: lead.created_at,
          },
        ],
      };
    }

    if (subRoute === 'predicted-intelligence') {
      return {
        success: true,
        data: {
          lead_id: lead.id,
          ai_score: lead.ai_score || 88,
          win_probability: 78.5,
          churn_risk: 'LOW',
          estimated_revenue: 12500.0,
          recommended_lane: 'INNSA -> NLRTM',
          top_features: ['Active import license verified', 'Consistent monthly volume', 'Prompt inquiry response'],
        },
      };
    }

    if (method === 'PUT' || method === 'PATCH') {
      let body = {};
      try {
        body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
      } catch {}
      Object.assign(lead, body, { updated_at: new Date().toISOString() });
      return { success: true, data: lead, ...lead };
    }

    if (method === 'DELETE') {
      leadsStore = leadsStore.filter((l) => l.id !== leadId);
      return { success: true, message: 'Lead deleted successfully' };
    }

    return {
      success: true,
      data: lead,
      ...lead,
    };
  }

  // ── Active Users and Team Members ──────────────────────────────────────────
  if (cleanPath === '/api/v1/users' || cleanPath === '/api/v1/users/') {
    if (method === 'GET') {
      return {
        success: true,
        data: teamMembersStore,
      };
    }
  }

  if (cleanPath.startsWith('/api/v1/users/invites/') && method === 'DELETE') {
    const inviteId = parseInt(cleanPath.split('/api/v1/users/invites/')[1], 10);
    invitationsStore = invitationsStore.filter(i => i.id !== inviteId);
    saveStore('invitations', invitationsStore);
    return {
      success: true,
      message: 'Invitation canceled successfully',
    };
  }

  if (cleanPath === '/api/v1/users/invites' || cleanPath === '/api/v1/users/invites/') {
    if (method === 'GET') {
      return {
        success: true,
        data: invitationsStore,
      };
    }
  }

  if ((cleanPath === '/api/v1/users/invite' || cleanPath === '/api/v1/users/invites') && method === 'POST') {
    let body = {};
    try {
      body = typeof opts.body === 'string' ? JSON.parse(opts.body) : (opts.body || {});
    } catch {}
    const roleNames = { 1: 'SUPER_ADMIN', 2: 'OPERATIONS_MANAGER', 3: 'PRICING_LEAD', 4: 'SALES', 5: 'FINANCE' };
    const newInvite = {
      id: Date.now(),
      email: body.email || 'user@logisticshq.in',
      role_id: Number(body.role_id) || 2,
      role_name: roleNames[Number(body.role_id)] || 'MEMBER',
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
    };
    invitationsStore = [newInvite, ...invitationsStore];
    saveStore('invitations', invitationsStore);
    return {
      success: true,
      message: 'Invitation sent successfully',
      data: newInvite,
    };
  }

  if (cleanPath.includes('/api/v1/users/') && cleanPath.endsWith('/role') && (method === 'PATCH' || method === 'PUT')) {
    const parts = cleanPath.split('/');
    const userId = parseInt(parts[parts.length - 2], 10);
    let body = {};
    try {
      body = typeof opts.body === 'string' ? JSON.parse(opts.body) : (opts.body || {});
    } catch {}
    const roleId = Number(body.role_id) || 2;
    const roleNames = { 1: 'SUPER_ADMIN', 2: 'OPERATIONS_MANAGER', 3: 'PRICING_LEAD', 4: 'SALES', 5: 'FINANCE' };
    const newRoleName = roleNames[roleId] || 'MEMBER';
    teamMembersStore = teamMembersStore.map(u => {
      if (u.id === userId || u.user_id === userId) {
        return { ...u, role_id: roleId, role_name: newRoleName, role: newRoleName };
      }
      return u;
    });
    saveStore('team_members', teamMembersStore);
    return {
      success: true,
      message: 'Role updated successfully',
    };
  }

  if (cleanPath.startsWith('/api/v1/users/') && method === 'DELETE' && !cleanPath.includes('/invites')) {
    const idStr = cleanPath.split('/api/v1/users/')[1];
    const userId = parseInt(idStr, 10);
    teamMembersStore = teamMembersStore.filter(u => u.id !== userId && u.user_id !== userId);
    saveStore('team_members', teamMembersStore);
    return {
      success: true,
      message: 'User removed successfully',
    };
  }

  // ── Connected Mailboxes ────────────────────────────────────────────────────
  if (cleanPath.includes('/mailboxes')) {
    return {
      success: true,
      data: [
        { id: 1, email: 'sales@logisticshq.in', display_name: 'Sales Inbound', status: 'CONNECTED' },
      ],
    };
  }

  // ── Outreach: same rules as the server (outreachModel.js) ─────────────────
  if (cleanPath.startsWith('/api/v1/outreach')) {
    const o = outreachStore;
    const save = () => saveStore('outreach', o);
    const now = new Date().toISOString();
    const fail = (status, message) => ({ success: false, status, error: { message } });
    const bodyOf = () => {
      try { return typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {}; } catch { return {}; }
    };
    const leadIds = new Set(leadsStore.map((l) => Number(l.id)));
    const leadById = (id) => leadsStore.find((l) => Number(l.id) === Number(id));
    const withLead = (a) => {
      const l = a.lead_id ? leadById(a.lead_id) : null;
      return { ...a, lead_company_name: l?.company_name ?? null, lead_contact_name: l?.contact_name ?? null, lead_email: l?.email ?? null, creator_name: 'You' };
    };
    const sub = cleanPath.replace('/api/v1/outreach', '');
    let m;

    if (sub === '/analytics' && method === 'GET') {
      return outreachAnalytics({
        campaigns: o.campaigns,
        activities: o.activities.map(withLead),
        audienceLeadIds: o.audience.map((x) => x.lead_id),
      });
    }
    if (sub === '/campaigns' && method === 'GET') return { data: o.campaigns, total_count: o.campaigns.length };
    if (sub === '/campaigns' && method === 'POST') {
      const b = bodyOf();
      if (!String(b.name ?? '').trim()) return fail(400, 'Give the campaign a name.');
      const c = { id: o.nextId++, name: String(b.name).trim(), description: b.description || '', channel: b.channel || 'EMAIL', status: 'DRAFT', created_at: now, updated_at: now };
      o.campaigns.unshift(c);
      // The New Campaign form's first email becomes step 1, as on the server.
      if (String(b.subject ?? '').trim() || String(b.body ?? '').trim()) {
        o.steps.push({ id: o.nextId++, campaign_id: c.id, step_number: 1, channel: 'EMAIL', name: 'First email', subject: String(b.subject ?? '').trim(), body: String(b.body ?? '').trim(), template: String(b.body ?? '').trim(), delay_days: 0, created_at: now, updated_at: now });
      }
      save();
      return { data: c };
    }
    if ((m = sub.match(/^\/campaigns\/(\d+)(\/.*)?$/))) {
      const id = Number(m[1]);
      const rest = m[2] || '';
      const c = o.campaigns.find((x) => x.id === id);
      if (!c) return fail(404, 'Campaign not found.');
      const steps = () => o.steps.filter((x) => x.campaign_id === id).sort((a, b) => a.step_number - b.step_number);
      const audience = () => o.audience.filter((x) => x.campaign_id === id);
      const renumber = () => steps().forEach((x, i) => { x.step_number = i + 1; });
      if (rest === '' && method === 'GET') return { data: { ...c, sequences: steps() } };
      if (rest === '' && method === 'DELETE') {
        o.campaigns = o.campaigns.filter((x) => x.id !== id);
        o.steps = o.steps.filter((x) => x.campaign_id !== id);
        o.audience = o.audience.filter((x) => x.campaign_id !== id);
        save(); return { success: true };
      }
      if (rest === '/activate' && method === 'POST') {
        const problem = launchProblem(c, steps(), audience());
        if (problem) return fail(400, problem);
        c.status = 'ACTIVE'; c.updated_at = now; save(); return { data: c };
      }
      if (rest === '/pause' && method === 'POST') {
        if (c.status !== 'ACTIVE') return fail(400, 'Only running campaigns can be paused.');
        c.status = 'PAUSED'; c.updated_at = now; save(); return { data: c };
      }
      if (rest === '/sequence' && method === 'GET') return steps();
      if (rest === '/sequence' && method === 'POST') {
        const b = bodyOf();
        const problem = stepProblem(b);
        if (problem) return fail(400, problem);
        const step = { id: o.nextId++, campaign_id: id, step_number: steps().length + 1, channel: b.channel || 'EMAIL', name: b.name || '', subject: b.subject || '', body: b.body || '', template: b.body || '', delay_days: Number(b.delay_days) || 0, created_at: now, updated_at: now };
        o.steps.push(step); save(); return step;
      }
      if (rest === '/sequence/reorder' && method === 'PUT') {
        (bodyOf().step_ids || []).forEach((sid, i) => { const st = o.steps.find((x) => x.id === Number(sid) && x.campaign_id === id); if (st) st.step_number = i + 1; });
        save(); return { success: true };
      }
      if ((m = rest.match(/^\/sequence\/(\d+)$/))) {
        const st = o.steps.find((x) => x.id === Number(m[1]) && x.campaign_id === id);
        if (!st) return fail(404, 'Step not found.');
        if (method === 'DELETE') { o.steps = o.steps.filter((x) => x !== st); renumber(); save(); return { success: true }; }
        if (method === 'PUT') {
          const b = bodyOf();
          if (Number(b.delay_days) < 0) return fail(400, "Wait days can't be negative.");
          Object.assign(st, { name: b.name ?? st.name, subject: b.subject ?? st.subject, body: b.body ?? st.body, template: b.body ?? st.template, delay_days: Number(b.delay_days ?? st.delay_days) || 0, updated_at: now });
          save(); return st;
        }
      }
      if ((rest === '/audience' || rest === '/recipients') && method === 'GET') {
        const leads = audience().map((x) => ({ ...leadById(x.lead_id), id: x.lead_id, added_at: x.added_at })).filter((x) => x.company_name !== undefined);
        return rest === '/audience' ? { leads } : leads;
      }
      if (rest === '/audience' && method === 'POST') {
        const ids = (bodyOf().lead_ids || []).map(Number);
        if (ids.length === 0) return fail(400, 'Choose at least one lead to add.');
        if (ids.some((x) => !leadIds.has(x))) return fail(400, 'One of those leads was not found in your company.');
        ids.forEach((lid) => { if (!o.audience.some((x) => x.campaign_id === id && x.lead_id === lid)) o.audience.push({ campaign_id: id, lead_id: lid, added_at: now }); });
        save(); return { success: true };
      }
      if ((m = rest.match(/^\/audience\/(\d+)$/)) && method === 'DELETE') {
        o.audience = o.audience.filter((x) => !(x.campaign_id === id && x.lead_id === Number(m[1])));
        save(); return { success: true };
      }
      if (rest === '/analytics' && method === 'GET') {
        return outreachAnalytics({ campaigns: [c], activities: [], audienceLeadIds: audience().map((x) => x.lead_id) });
      }
      if (rest === '/activity' || rest === '/leads') return [];
      if (rest === '/insights') return { insights: [] };
    }
    if (sub === '/activities' && method === 'POST') {
      const { error, activity } = cleanActivity(bodyOf(), leadIds);
      if (error) return fail(400, error);
      const a = { ...activity, id: o.nextId++, customer_id: activity.customer_id ?? null, description: activity.description ?? null, scheduled_at: activity.scheduled_at || null, completed_at: activity.status === 'COMPLETED' ? now : null, created_at: now, updated_at: now, created_by: 1 };
      o.activities.unshift(a); save();
      return { id: a.id, success: true };
    }
    if ((m = sub.match(/^\/activities\/(\d+)(\/complete)?$/))) {
      const a = o.activities.find((x) => x.id === Number(m[1]));
      if (!a) return fail(404, 'Resource not found');
      if (m[2] && method === 'PUT') { a.status = 'COMPLETED'; a.completed_at = now; a.updated_at = now; save(); return { success: true }; }
      if (method === 'GET') return withLead(a);
      if (method === 'DELETE') { o.activities = o.activities.filter((x) => x !== a); save(); return { success: true }; }
      if (method === 'PUT') {
        const { error, activity } = cleanActivity(bodyOf(), leadIds);
        if (error) return fail(400, error);
        Object.assign(a, activity, { completed_at: activity.status === 'COMPLETED' ? (a.completed_at || now) : null, updated_at: now });
        save(); return { success: true };
      }
    }
    if (sub === '/conversion-funnel') {
      return { stages: [
        { stage: 'Campaign Audience', count: new Set(o.audience.map((x) => x.lead_id)).size },
        { stage: 'Recipients Contacted', count: new Set(o.activities.filter((a) => a.lead_id).map((a) => a.lead_id)).size },
        { stage: 'Qualified Prospects', count: 0 }, { stage: 'Leads Generated', count: 0 }, { stage: 'Converted Customers', count: 0 },
      ] };
    }
    if (sub === '/generate-email') return fail(503, 'Email writing help is not available in the demo.');
    if (sub.startsWith('/prospects') || sub.startsWith('/follow-ups')) return method === 'GET' ? [] : fail(400, 'Not available in the demo.');
  }

  // ── Invoices Endpoints ──────────────────────────────────────────────────────
  // Reports: worked out from the demo records by the server's rules.
  if (cleanPath === '/api/v1/reports/advanced') {
    const q = new URLSearchParams(path.split('?')[1] || '');
    return buildReport(q.get('report_type') || 'OPERATIONAL_VOLUME', q.get('date_range') || 'LAST_90D', {
      shipments: shipmentsStore, invoices: invoicesStore, quotations: quotationsStore,
      rfqs: rfqsStore, leads: leadsStore, contracts: contractsStore,
    });
  }
  if (cleanPath === '/api/v1/reports/export' && method === 'POST') {
    const readBody = () => {
      try { return typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {}; } catch { return {}; }
    };
    const body = readBody();
    const rep = buildReport(body.report_type || 'OPERATIONAL_VOLUME', body.date_range || 'LAST_90D', {
      shipments: shipmentsStore, invoices: invoicesStore, quotations: quotationsStore,
      rfqs: rfqsStore, leads: leadsStore, contracts: contractsStore,
    });
    const json = body.export_format === 'JSON';
    const csv = [`Report Type,${rep.report_type},Date Range,${rep.date_range}`, 'Period,Metric Value,Volume/Count,Status',
      ...rep.historical_series.map((p) => `${p.period},${Number(p.value).toFixed(2)},${p.volume},ACTUAL`)].join('\n');
    return {
      id: Date.now(), status: 'COMPLETED', report_type: rep.report_type, export_format: json ? 'JSON' : 'CSV',
      export_content: json ? JSON.stringify(rep, null, 2) : `${csv}\n`,
      file_name: `LogisticsHQ_${rep.report_type}.${json ? 'json' : 'csv'}`,
    };
  }
  if (cleanPath === '/api/v1/reports/history') return { snapshots: [] };
  if (cleanPath === '/api/v1/reports/distributions') return { distributions: [] };

  if (cleanPath.startsWith('/api/v1/invoices')) {
    // 1. KPI Stats
    if (cleanPath.includes('kpi-stats')) {
      const payments = invoicesStore.flatMap((inv) => (inv.payments || []).map((p) => ({ ...p, invoice_id: p.invoice_id ?? inv.id })));
      const stats = invoiceKpis(invoicesStore, payments);
      return { success: true, data: stats, ...stats };
    }

    if (cleanPath.includes('finance-summary')) {
      const totalAmount = invoicesStore.reduce((acc, inv) => acc + Number(inv.amount || inv.total_amount || 0), 0);
      const overdueAmount = invoicesStore
        .filter((inv) => String(inv.status).toLowerCase() === 'overdue')
        .reduce((acc, inv) => acc + Number(inv.amount || inv.total_amount || 0), 0);
      return {
        success: true,
        data: {
          total_receivables: totalAmount,
          overdue: overdueAmount,
          current: Math.max(0, totalAmount - overdueAmount),
        },
      };
    }

    // 2. Record Payment: POST /api/v1/invoices/:id/payments
    if (method === 'POST' && cleanPath.endsWith('/payments')) {
      const parts = cleanPath.split('/');
      const id = parts[parts.length - 2];
      let body = {};
      try {
        body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
      } catch {}

      const idx = invoicesStore.findIndex((inv) => String(inv.id) === String(id) || inv.invoice_number === id || inv.invoiceNumber === id);
      if (idx !== -1) {
        const inv = { ...invoicesStore[idx] };
        const paymentAmt = Number(body.amount || 0);
        const balanceNow = Number(inv.balance_due ?? inv.balance ?? 0);
        const refusePayment = (message) => ({ success: false, status: 400, error: { message } });
        const current = effectiveInvoiceStatus(inv);
        if (current === 'Draft' || current === 'Pending Approval') return refusePayment('Issue the invoice before recording payments');
        if (current === 'Cancelled') return refusePayment('Cannot record payments on cancelled invoices');
        if (current === 'Paid') return refusePayment('Invoice is already fully paid');
        if (!(paymentAmt > 0)) return refusePayment('Payment amount must be greater than zero');
        if (paymentAmt > balanceNow + 0.01) return refusePayment(`Payment amount (${paymentAmt.toFixed(2)}) exceeds remaining balance due (${balanceNow.toFixed(2)})`);
        const prevPaid = Number(inv.paid_amount || inv.amountPaid || 0);
        const newPaid = prevPaid + paymentAmt;
        const total = Number(inv.total_amount || inv.amount || 0);
        const newBal = Math.max(0, total - newPaid);

        inv.paid_amount = newPaid;
        inv.amountPaid = newPaid;
        inv.balance_due = newBal;
        inv.balance = newBal;

        if (newBal === 0) {
          inv.status = 'Paid';
          inv.payment_status = 'PAID';
        } else {
          inv.status = 'Partially Paid';
          inv.payment_status = 'PARTIALLY_PAID';
        }

        const newPayment = {
          id: Date.now(),
          payment_ref: body.payment_ref || `PAY-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
          amount: paymentAmt,
          payment_method: body.payment_method || 'Wire Transfer',
          payment_date: body.payment_date || new Date().toISOString().split('T')[0],
          notes: body.notes || '',
          status: 'COMPLETED',
        };

        inv.payments = [newPayment, ...(inv.payments || [])];
        invoicesStore[idx] = inv;
        saveStore('invoices', invoicesStore);
        return {
          success: true,
          data: inv,
          ...inv,
        };
      }
    }

    // 3. Issue Invoice: POST /api/v1/invoices/:id/issue
    if (method === 'POST' && cleanPath.endsWith('/issue')) {
      const parts = cleanPath.split('/');
      const id = parts[parts.length - 2];
      const idx = invoicesStore.findIndex((inv) => String(inv.id) === String(id) || inv.invoice_number === id || inv.invoiceNumber === id);
      if (idx !== -1) {
        const inv = { ...invoicesStore[idx], status: 'Issued', payment_status: 'UNPAID' };
        invoicesStore[idx] = inv;
        saveStore('invoices', invoicesStore);
        return { success: true, data: inv, ...inv };
      }
    }

    // 4. Cancel Invoice: POST /api/v1/invoices/:id/cancel
    if (method === 'POST' && cleanPath.endsWith('/cancel')) {
      const parts = cleanPath.split('/');
      const id = parts[parts.length - 2];
      const idx = invoicesStore.findIndex((inv) => String(inv.id) === String(id) || inv.invoice_number === id || inv.invoiceNumber === id);
      if (idx !== -1) {
        const inv = { ...invoicesStore[idx], status: 'Cancelled', balance: 0, balance_due: 0 };
        invoicesStore[idx] = inv;
        saveStore('invoices', invoicesStore);
        return { success: true, data: inv, ...inv };
      }
    }

    // 5. Update Invoice: PUT /api/v1/invoices/:id
    if (method === 'PUT') {
      const parts = cleanPath.split('/');
      const id = parts[parts.length - 1];
      let body = {};
      try {
        body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
      } catch {}

      const idx = invoicesStore.findIndex((inv) => String(inv.id) === String(id) || inv.invoice_number === id || inv.invoiceNumber === id);
      if (idx !== -1) {
        const existing = invoicesStore[idx];

        // Guard: Prevent unauthorized changes to issued or paid invoices
        const statusUpper = (existing.status || '').toUpperCase();
        if ((statusUpper === 'ISSUED' || statusUpper === 'PAID' || existing.payment_status === 'PAID') && body.status !== 'Cancelled') {
          if (body.line_items || body.subtotal !== undefined || body.total_amount !== undefined) {
            return {
              success: false,
              status: 400,
              code: 'IMMUTABLE_RECORD',
              error: 'An issued or paid invoice cannot be edited. Cancel it and create a new one with the right charges.',
            };
          }
        }

        const subtotal = body.subtotal !== undefined ? Number(Number(body.subtotal).toFixed(2)) : existing.subtotal;
        const tax = body.tax_amount !== undefined ? Number(Number(body.tax_amount).toFixed(2)) : existing.tax_amount;
        const discount = body.discount_amount !== undefined ? Number(Number(body.discount_amount).toFixed(2)) : existing.discount_amount;
        const total = Number((subtotal + tax - discount).toFixed(2));
        const paid = existing.paid_amount || 0;
        const bal = Number(Math.max(0, total - paid).toFixed(2));

        const updated = {
          ...existing,
          ...body,
          subtotal,
          tax_amount: tax,
          tax,
          discount_amount: discount,
          discount,
          total_amount: total,
          amount: total,
          paid_amount: paid,
          amountPaid: paid,
          balance_due: bal,
          balance: bal,
          status: body.status || existing.status,
          line_items: body.line_items || existing.line_items,
          lineItems: body.line_items || existing.lineItems,
          updated_at: new Date().toISOString(),
        };
        invoicesStore[idx] = updated;
        saveStore('invoices', invoicesStore);
        return { success: true, data: updated, ...updated };
      }
    }

    // 6. Create Invoice: POST /api/v1/invoices
    if (method === 'POST') {
      let body = {};
      try {
        body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
      } catch {}

      // Idempotency check: Prevent duplicate invoice generation for the same shipment
      if (body.shipment_id && !body.is_supplementary) {
        const existing = invoicesStore.find(
          (inv) =>
            (inv.shipment_id === body.shipment_id || String(inv.shipment_id) === String(body.shipment_id)) &&
            inv.status !== 'Cancelled'
        );
        if (existing) {
          return { success: true, data: existing, ...existing, already_exists: true, message: 'Existing freight invoice returned' };
        }
      }

      // Auto-resolve lineage from linked shipment
      if (body.shipment_id) {
        const shp = shipmentsStore.find((s) => s.id === body.shipment_id || s.shipment_number === body.shipment_number);
        if (shp) {
          body.customer_id = body.customer_id || shp.customer_id;
          body.customer_name = body.customer_name || shp.customer_name;
          body.booking_id = body.booking_id || shp.booking_id;
          body.booking_number = body.booking_number || shp.booking_number;
          body.quotation_id = body.quotation_id || shp.source_quotation_id;
          body.quote_number = body.quote_number || shp.source_quote_number;
          body.origin = body.origin || shp.origin;
          body.destination = body.destination || shp.destination;
        }
      }

      const nextId = invoicesStore.length > 0 ? Math.max(...invoicesStore.map((i) => Number(i.id) || 0)) + 1 : 301;
      const numStr = String(nextId).padStart(3, '0');
      const invoiceNumber = body.invoice_number || body.invoiceNumber || `INV-2026-${numStr}`;

      const lineItems = (body.line_items || []).map((it, idx) => ({
        id: idx + 1,
        description: it.description || 'Freight Services',
        service_category: it.service_category || 'Freight',
        quantity: Number(it.quantity || 1),
        rate: Number(it.unit_price || 0),
        unit_price: Number(it.unit_price || 0),
        amount: Number((Number(it.quantity || 1) * Number(it.unit_price || 0)).toFixed(2)),
        total_amount: Number((Number(it.quantity || 1) * Number(it.unit_price || 0)).toFixed(2)),
      }));

      // Same rules as the server: the lines set the subtotal, and a new
      // invoice starts as a draft or is issued straight away.
      const subtotal = lineItems.length === 0 && body.subtotal !== undefined
        ? Number(Number(body.subtotal).toFixed(2))
        : Number(lineItems.reduce((acc, it) => acc + it.amount, 0).toFixed(2));
      const tax = Number(Number(body.tax_amount || 0).toFixed(2));
      const discount = Number(Number(body.discount_amount || 0).toFixed(2));
      const total = Number((subtotal + tax - discount).toFixed(2));
      const askedStatus = String(body.status || 'draft').trim().toLowerCase();
      if (askedStatus !== 'draft' && askedStatus !== 'issued') {
        return { success: false, status: 400, error: { message: 'A new invoice starts as a draft or is issued straight away' } };
      }
      const initialStatus = askedStatus === 'issued' ? 'Issued' : 'Draft';

      const newInv = {
        id: nextId,
        invoice_number: invoiceNumber,
        invoiceNumber: invoiceNumber,
        customer_id: body.customer_id || 101,
        customer_name: body.customer_name || 'Apex Global Logistics Corp',
        customer: body.customer_name || 'Apex Global Logistics Corp',
        customer_address: body.customer_address || '123 Harbor Blvd, Trade City',
        customer_country: body.customer_country || 'USA',
        customerCountry: body.customer_country || 'USA',
        shipment_id: body.shipment_id || null,
        shipment_number: body.shipment_number || '',
        shipmentNumber: body.shipment_number || '',
        booking_id: body.booking_id || null,
        booking_number: body.booking_number || '',
        bookingNumber: body.booking_number || '',
        quotation_id: body.quotation_id || null,
        quote_number: body.quote_number || '',
        route: body.route || (body.origin && body.destination ? `${body.origin} ➔ ${body.destination}` : 'Nhava Sheva ➔ Rotterdam'),
        origin: body.origin || '',
        destination: body.destination || '',
        currency: body.currency || 'USD',
        subtotal,
        tax_amount: tax,
        tax,
        discount_amount: discount,
        discount,
        total_amount: total,
        total: total,
        amount: total,
        paid_amount: 0,
        amountPaid: 0,
        balance_due: total,
        balance: total,
        status: initialStatus,
        payment_status: 'UNPAID',
        issue_date: body.invoice_date || new Date().toISOString().split('T')[0],
        invoiceDate: body.invoice_date || new Date().toISOString().split('T')[0],
        due_date: body.due_date || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        dueDate: body.due_date || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        payment_terms: body.payment_terms || 'Net 30',
        creator: 'Varun Kanade',
        type: 'CUSTOMER_AR',
        line_items: lineItems,
        lineItems: lineItems,
        payments: [],
        created_at: new Date().toISOString(),
      };

      invoicesStore = [newInv, ...invoicesStore];
      saveStore('invoices', invoicesStore);
      return { success: true, data: newInv, ...newInv };
    }

    if (cleanPath === '/api/v1/invoices/payments') {
      const all = invoicesStore.flatMap((inv) => (inv.payments || []).map((p) => ({ ...p, invoice_id: p.invoice_id ?? inv.id, invoice_number: inv.invoice_number })));
      return { success: true, data: all };
    }

    // 7. Get Single Invoice: GET /api/v1/invoices/:id
    const parts = cleanPath.split('/');
    if (parts.length > 4 && parts[4] && !parts[4].includes('kpi-stats') && !parts[4].includes('finance-summary')) {
      const id = parts[4];
      const found = invoicesStore.find((inv) => String(inv.id) === String(id) || inv.invoice_number === id || inv.invoiceNumber === id);
      if (found) {
        const shown = withEffectiveStatus(found);
        return { success: true, data: shown, ...shown };
      }
      return { success: false, status: 404, error: { message: 'That record was not found.' } };
    }

    // 8. List Invoices: GET /api/v1/invoices (same status rule, search and paging as the backend)
    const listParams = new URLSearchParams(path.split('?')[1] || '');
    const forShipment = listParams.get('shipment_id');
    const listed = applyInvoiceQuery(forShipment ? invoicesStore.filter((inv) => String(inv.shipment_id) === forShipment) : invoicesStore, {
      status: listParams.get('status') || '',
      search: listParams.get('search') || '',
      page: listParams.get('page') || 1,
      pageSize: listParams.get('page_size') || 10,
    });
    return { success: true, data: listed, ...listed };
  }

  // ── Debit Notes Endpoints ───────────────────────────────────────────────────
  if (cleanPath.startsWith('/api/v1/debit-notes')) {
    // 1. KPI Stats
    if (cleanPath.includes('kpi-stats')) {
      const issuedNotes = debitNotesStore.filter((d) => d.status === 'ISSUED' || d.status === 'ACKNOWLEDGED');
      const draftNotes = debitNotesStore.filter((d) => d.status === 'DRAFT');
      const voidNotes = debitNotesStore.filter((d) => d.status === 'VOID');

      const issuedAmt = issuedNotes.reduce((acc, d) => acc + Number(d.total_amount || d.amount || 0), 0);
      const draftAmt = draftNotes.reduce((acc, d) => acc + Number(d.total_amount || d.amount || 0), 0);
      const voidAmt = voidNotes.reduce((acc, d) => acc + Number(d.total_amount || d.amount || 0), 0);

      const stats = {
        total_issued: {
          amount: `$${issuedAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          display_amount: `$${issuedAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          count: issuedNotes.length,
        },
        draft: {
          amount: `$${draftAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          display_amount: `$${draftAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          count: draftNotes.length,
        },
        outstanding: {
          amount: `$${issuedAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          display_amount: `$${issuedAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          count: issuedNotes.length,
        },
        void: {
          amount: `$${voidAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          display_amount: `$${voidAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          count: voidNotes.length,
        },
        acknowledged: {
          amount: `$${debitNotesStore.filter((d) => d.status === 'ACKNOWLEDGED').reduce((acc, d) => acc + Number(d.total_amount || d.amount || 0), 0).toFixed(2)}`,
          count: debitNotesStore.filter((d) => d.status === 'ACKNOWLEDGED').length,
        },
        pending: {
          amount: `$${debitNotesStore.filter((d) => d.status === 'ISSUED').reduce((acc, d) => acc + Number(d.total_amount || d.amount || 0), 0).toFixed(2)}`,
          count: debitNotesStore.filter((d) => d.status === 'ISSUED').length,
        },
      };

      return {
        success: true,
        data: stats,
        ...stats,
      };
    }

    // 2. Issue Debit Note: POST /api/v1/debit-notes/:id/issue
    if (method === 'POST' && cleanPath.endsWith('/issue')) {
      const parts = cleanPath.split('/');
      const id = parts[parts.length - 2];
      const idx = debitNotesStore.findIndex((d) => String(d.id) === String(id) || d.debit_note_number === id);
      if (idx !== -1) {
        const dn = { ...debitNotesStore[idx], status: 'ISSUED' };
        debitNotesStore[idx] = dn;
        saveStore('debit_notes', debitNotesStore);
        return { success: true, data: dn, ...dn };
      }
    }

    // 3. Void Debit Note: POST /api/v1/debit-notes/:id/void
    if (method === 'POST' && cleanPath.endsWith('/void')) {
      const parts = cleanPath.split('/');
      const id = parts[parts.length - 2];
      const idx = debitNotesStore.findIndex((d) => String(d.id) === String(id) || d.debit_note_number === id);
      if (idx !== -1) {
        const dn = { ...debitNotesStore[idx], status: 'VOID' };
        debitNotesStore[idx] = dn;
        saveStore('debit_notes', debitNotesStore);
        return { success: true, data: dn, ...dn };
      }
    }

    // Update Debit Note: PUT or PATCH /api/v1/debit-notes/:id
    if ((method === 'PUT' || method === 'PATCH') && !cleanPath.endsWith('/issue') && !cleanPath.endsWith('/void')) {
      const parts = cleanPath.split('/');
      const id = parts[4];
      const idx = debitNotesStore.findIndex((d) => String(d.id) === String(id) || d.debit_note_number === id);
      if (idx !== -1) {
        let body = {};
        try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {}; } catch { body = {}; }
        if (debitNotesStore[idx].status === 'ISSUED' && body.status !== 'VOID') {
          return {
            success: false,
            error: 'Cannot modify an ISSUED debit note. Status changes to VOID are permitted, or a revised debit note must be generated.',
          };
        }
        debitNotesStore[idx] = { ...debitNotesStore[idx], ...body, updated_at: new Date().toISOString() };
        saveStore('debit_notes', debitNotesStore);
        return { success: true, data: debitNotesStore[idx], ...debitNotesStore[idx] };
      }
    }

    // 4. Create Debit Note: POST /api/v1/debit-notes
    if (method === 'POST') {
      let body = {};
      try {
        body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
      } catch {}

      const nextId = debitNotesStore.length > 0 ? Math.max(...debitNotesStore.map((d) => Number(d.id) || 0)) + 1 : 401;
      const numStr = String(nextId).padStart(3, '0');
      const debitNoteNumber = body.debit_note_number || body.debitNoteNumber || `DN-2026-${numStr}`;

      const lineItems = (body.line_items || body.lines || []).map((it, idx) => ({
        id: idx + 1,
        description: it.description || 'Adjustment Charge',
        service_category: it.service_category || 'Ancillary Adjustment',
        quantity: Number(it.quantity || 1),
        unit_price: Number(it.unit_price || it.rate || 0),
        total_amount: Number(it.total_amount || it.amount || (Number(it.quantity || 1) * Number(it.unit_price || it.rate || 0))),
      }));

      const subtotal = body.amount !== undefined ? Number(body.amount) : lineItems.reduce((acc, it) => acc + it.total_amount, 0);
      const tax = Number(body.tax_amount || body.tax || 0);
      const total = Number(body.total || (subtotal + tax));
      const status = body.status || (body.issue_immediately ? 'ISSUED' : 'DRAFT');

      const newDN = {
        id: nextId,
        debit_note_number: debitNoteNumber,
        debitNoteNumber,
        customer_id: body.customer_id || 101,
        customer_name: body.customer_name || 'Apex Global Logistics Corp',
        customer: body.customer_name || 'Apex Global Logistics Corp',
        customer_address: 'Pune, Maharashtra, India',
        customer_country: 'India',
        shipment_number: body.shipment_number || '',
        invoice_number: body.invoice_number || '',
        reason: body.reason || 'Ancillary freight adjustment',
        notes: body.notes || body.reason || '',
        currency: body.currency || 'USD',
        subtotal,
        tax_amount: tax,
        total_amount: total,
        amount: total,
        status,
        issue_date: body.issue_date || new Date().toISOString().split('T')[0],
        due_date: body.due_date || new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        created_at: new Date().toISOString(),
        line_items: lineItems,
        lineItems,
      };

      debitNotesStore = [newDN, ...debitNotesStore];
      saveStore('debit_notes', debitNotesStore);
      return { success: true, data: newDN, ...newDN };
    }

    // 5. Get Single Debit Note: GET /api/v1/debit-notes/:id
    const parts = cleanPath.split('/');
    if (parts.length > 4 && parts[4] && !parts[4].includes('kpi-stats')) {
      const id = parts[4];
      const found = debitNotesStore.find((d) => String(d.id) === String(id) || d.debit_note_number === id);
      if (found) {
        return { success: true, data: found, ...found };
      }
    }

    // 6. List Debit Notes: GET /api/v1/debit-notes
    return {
      success: true,
      data: {
        debit_notes: debitNotesStore,
        total: debitNotesStore.length,
      },
      debit_notes: debitNotesStore,
      total: debitNotesStore.length,
    };
  }

  // ── Credit Notes Endpoints ──────────────────────────────────────────────────
  if (cleanPath.startsWith('/api/v1/credit-notes')) {
    const parts = cleanPath.split('/');
    const cnId = parts[4] && !isNaN(parseInt(parts[4], 10)) ? parseInt(parts[4], 10) : null;
    const subAction = parts[5];

    // Stats / Summary
    if (cleanPath.includes('/stats') || cleanPath.includes('/summary')) {
      const stats = {
        total_credit_notes: creditNotesStore.length,
        total_issued: creditNotesStore.filter((c) => c.status === 'ISSUED').length,
        total_draft: creditNotesStore.filter((c) => c.status === 'DRAFT').length,
        total_void: creditNotesStore.filter((c) => c.status === 'VOID').length,
        total_credit_amount: creditNotesStore.reduce((sum, c) => sum + Number(c.total_amount || c.amount || 0), 0),
        issued_amount: creditNotesStore.filter((c) => c.status === 'ISSUED').reduce((sum, c) => sum + Number(c.total_amount || c.amount || 0), 0),
        draft_amount: creditNotesStore.filter((c) => c.status === 'DRAFT').reduce((sum, c) => sum + Number(c.total_amount || c.amount || 0), 0),
        void_amount: creditNotesStore.filter((c) => c.status === 'VOID').reduce((sum, c) => sum + Number(c.total_amount || c.amount || 0), 0),
        currency: 'USD',
      };
      return { success: true, data: stats, stats };
    }

    // Issue Credit Note: POST /api/v1/credit-notes/:id/issue
    if (cnId && subAction === 'issue' && method === 'POST') {
      const idx = creditNotesStore.findIndex((c) => c.id === cnId);
      if (idx !== -1) {
        creditNotesStore[idx].status = 'ISSUED';
        creditNotesStore[idx].issue_date = new Date().toISOString().split('T')[0];
        saveStore('credit_notes', creditNotesStore);
        return { success: true, data: creditNotesStore[idx], credit_note: creditNotesStore[idx] };
      }
    }

    // Void Credit Note: POST /api/v1/credit-notes/:id/void
    if (cnId && subAction === 'void' && method === 'POST') {
      const idx = creditNotesStore.findIndex((c) => c.id === cnId);
      if (idx !== -1) {
        creditNotesStore[idx].status = 'VOID';
        saveStore('credit_notes', creditNotesStore);
        return { success: true, data: creditNotesStore[idx], credit_note: creditNotesStore[idx] };
      }
    }

    // Update Draft: PUT /api/v1/credit-notes/:id
    if (cnId && (method === 'PUT' || method === 'PATCH')) {
      const idx = creditNotesStore.findIndex((c) => c.id === cnId);
      if (idx !== -1) {
        const payload = opts?.body ? (typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body) : {};
        if (creditNotesStore[idx].status === 'ISSUED' && payload.status !== 'VOID') {
          return {
            success: false,
            error: 'Cannot modify an ISSUED credit note. Status changes to VOID are permitted, or a revised credit note must be generated.',
          };
        }
        creditNotesStore[idx] = { ...creditNotesStore[idx], ...payload, updated_at: new Date().toISOString() };
        saveStore('credit_notes', creditNotesStore);
        return { success: true, data: creditNotesStore[idx], credit_note: creditNotesStore[idx] };
      }
    }

    // Create Credit Note: POST /api/v1/credit-notes
    if (method === 'POST') {
      const payload = opts?.body ? (typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body) : {};
      const nextId = creditNotesStore.length > 0 ? Math.max(...creditNotesStore.map((c) => c.id || 0)) + 1 : 451;
      const nextNum = payload.credit_note_number || payload.creditNoteNumber || `CN-2026-${String(nextId).padStart(3, '0')}`;
      const newCn = {
        id: nextId,
        credit_note_number: nextNum,
        creditNoteNumber: nextNum,
        invoice_id: payload.invoice_id || 301,
        reference_invoice: payload.reference_invoice || payload.invoice_number || 'INV-2026-001',
        invoice_number: payload.reference_invoice || payload.invoice_number || 'INV-2026-001',
        customer_id: payload.customer_id || 101,
        customer_name: payload.customer_name || 'Apex Global Logistics Corp',
        customer: payload.customer_name || 'Apex Global Logistics Corp',
        customer_address: payload.customer_address || 'Pune, Maharashtra, India',
        shipment_id: payload.shipment_id || 101,
        shipment_reference: payload.shipment_reference || payload.shipment_number || 'SH-2026-001',
        amount: Number(payload.total_amount || payload.amount || 100.0),
        total_amount: Number(payload.total_amount || payload.amount || 100.0),
        subtotal: Number(payload.subtotal || payload.amount || 100.0),
        tax_amount: Number(payload.tax_amount || 0.0),
        currency: payload.currency || 'USD',
        status: payload.status || 'DRAFT',
        reason_for_credit: payload.reason_for_credit || payload.reason || 'Correction in charges',
        reason: payload.reason_for_credit || payload.reason || 'Correction in charges',
        adjustment_explanation: payload.adjustment_explanation || 'Credit adjustment agreed per commercial review.',
        date: payload.date || new Date().toISOString().split('T')[0],
        issue_date: payload.date || new Date().toISOString().split('T')[0],
        created_at: new Date().toISOString(),
        lines: payload.lines || [{ id: 1, description: 'Freight adjustment', quantity: 1, unit_rate: 100.0, tax: 0, amount: 100.0 }],
        items: payload.items || [{ id: 1, description: 'Freight adjustment', quantity: 1, unit_rate: 100.0, tax: 0, amount: 100.0 }],
      };
      creditNotesStore.unshift(newCn);
      saveStore('credit_notes', creditNotesStore);
      return { success: true, data: newCn, credit_note: newCn };
    }

    // Get Single Credit Note: GET /api/v1/credit-notes/:id
    if (cnId) {
      const found = creditNotesStore.find((c) => c.id === cnId || String(c.id) === String(cnId));
      if (found) {
        return { success: true, data: found, credit_note: found, ...found };
      }
    }

    // List Credit Notes: GET /api/v1/credit-notes
    return {
      success: true,
      data: {
        credit_notes: creditNotesStore,
        total: creditNotesStore.length,
      },
      credit_notes: creditNotesStore,
      total: creditNotesStore.length,
    };
  }

  // ── Air rate cards (same rules as internal/airrates) ───────────────────────
  if (cleanPath.startsWith('/api/v1/air-rate-cards')) {
    const parts = cleanPath.replace(/\/+$/, '').split('/');
    const sub = parts[4];
    const readBody = () => {
      try { return typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {}; } catch { return {}; }
    };
    const toDay = (d) => (/^\d{4}-\d{2}-\d{2}/.test(String(d || '')) ? `${String(d).slice(0, 10)}T00:00:00Z` : null);
    const check = (c) => {
      const code = (v) => String(v || '').trim().toUpperCase();
      const card = { ...c, origin_airport: code(c.origin_airport), destination_airport: code(c.destination_airport), airline_code: code(c.airline_code), currency: code(c.currency) || 'USD', airline_name: String(c.airline_name || '').trim(), valid_from: toDay(c.valid_from), valid_to: toDay(c.valid_to) };
      if (!/^[A-Z]{3}$/.test(card.origin_airport) || !/^[A-Z]{3}$/.test(card.destination_airport)) return [card, 'origin and destination must be 3-letter airport codes, like BOM and DXB'];
      if (card.origin_airport === card.destination_airport) return [card, 'origin and destination must be different airports'];
      if (!/^[A-Z0-9]{2,3}$/.test(card.airline_code)) return [card, 'airline code must be the 2-letter IATA code, like EK or QR'];
      if (!card.airline_name) return [card, 'airline name is required'];
      if (!(Number(card.rate_normal) > 0)) return [card, 'the normal rate (under 45 kg) must be more than 0'];
      if (!card.valid_from || !card.valid_to) return [card, 'valid from and valid to dates are required; use YYYY-MM-DD, like 2027-01-31'];
      if (card.valid_to < card.valid_from) return [card, 'valid to must be on or after valid from'];
      return [card, null];
    };
    const nextId = () => Math.max(0, ...airRateCardsStore.map((c) => c.id)) + 1;
    const save = () => saveStore('air_rate_cards', airRateCardsStore);

    if (!sub && method === 'GET') {
      const q = new URLSearchParams(path.split('?')[1] || '');
      const today = new Date().toISOString().slice(0, 10);
      const data = airRateCardsStore.filter((c) => (!q.get('origin') || c.origin_airport === q.get('origin').toUpperCase())
        && (!q.get('destination') || c.destination_airport === q.get('destination').toUpperCase())
        && (!q.get('airline') || c.airline_code === q.get('airline').toUpperCase())
        && (q.get('status') !== 'valid' || (c.valid_from.slice(0, 10) <= today && c.valid_to.slice(0, 10) >= today))
        && (q.get('status') !== 'expired' || c.valid_to.slice(0, 10) < today))
        .sort((a, b) => `${a.origin_airport}${a.destination_airport}${a.airline_name}`.localeCompare(`${b.origin_airport}${b.destination_airport}${b.airline_name}`));
      return { success: true, data };
    }
    if (!sub && method === 'POST') {
      const [card, err] = check(readBody());
      if (err) return { success: false, status: 400, error: err };
      card.id = nextId();
      airRateCardsStore = [...airRateCardsStore, card];
      save();
      return { success: true, data: card };
    }
    if (sub === 'import' && method === 'POST') {
      const body = readBody();
      const rows = Array.isArray(body.cards) ? body.cards : [];
      if (!rows.length || rows.length > 2000) return { success: false, status: 400, error: 'a rate sheet needs 1 to 2000 rows' };
      const checked = rows.map(check);
      const problems = checked.map(([, err], i) => (err ? { row: i + 1, error: err } : null)).filter(Boolean);
      if (problems.length) return { success: false, status: 400, error: 'some rows need fixing; nothing was saved', problems };
      let id = nextId();
      airRateCardsStore = [...airRateCardsStore, ...checked.map(([card]) => ({ ...card, id: id++, source: card.source || body.source || null }))];
      save();
      return { success: true, data: { imported: rows.length } };
    }
    if (sub && method === 'DELETE') {
      const before = airRateCardsStore.length;
      airRateCardsStore = airRateCardsStore.filter((c) => c.id !== Number(sub));
      if (airRateCardsStore.length === before) return { success: false, status: 404, error: 'rate card not found' };
      save();
      return { success: true };
    }
  }

  // ── Rate Management Endpoints ───────────────────────────────────────────────
  if (cleanPath.startsWith('/api/v1/rates')) {
    // Same rules as the backend (see RateManagement/rateModel.js).
    const searchParams = new URLSearchParams(path.split('?')[1] || '');
    const parts = cleanPath.replace(/\/+$/, '').split('/');
    const sub = parts[4];
    const nowIso = new Date().toISOString();
    const readBody = () => {
      try { return typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {}; } catch { return {}; }
    };
    ratesStore = ratesStore.map(normalizeRate);

    if (!sub) {
      if (method === 'POST') {
        const body = readBody();
        const nextId = Math.max(0, ...ratesStore.map((r) => r.id)) + 1;
        const rate = normalizeRate({
          ...body,
          id: nextId,
          rate_reference: body.rate_reference || `RAT-${new Date().getFullYear()}-${String(8000 + nextId)}`,
          status: 'ACTIVE',
          version_number: 1,
          version_status: 'CURRENT',
          created_at: nowIso,
          updated_at: nowIso,
        });
        ratesStore = [rate, ...ratesStore];
        saveStore('rates', ratesStore);
        return { success: true, data: { ...rate, status: rateStatus(rate).status } };
      }
      const params = Object.fromEntries(searchParams.entries());
      const page = Math.max(1, parseInt(params.page, 10) || 1);
      const limit = Math.max(1, parseInt(params.limit, 10) || 20);
      const matched = ratesStore
        .filter((r) => matchesRate(r, params))
        .sort((x, y) => String(y.created_at || '').localeCompare(String(x.created_at || '')) || y.id - x.id)
        .map((r) => {
          const { status, days } = rateStatus(r);
          return { ...r, status, days_until_expiry: days };
        });
      return {
        success: true,
        data: {
          rates: matched.slice((page - 1) * limit, page * limit),
          total_count: matched.length,
          page,
          limit,
          total_pages: Math.max(1, Math.ceil(matched.length / limit)),
        },
      };
    }

    if (sub === 'summary') return { success: true, data: rateSummary(ratesStore) };

    const rateId = parseInt(sub, 10);
    if (!Number.isNaN(rateId)) {
      const idx = ratesStore.findIndex((r) => r.id === rateId);
      if (idx < 0) return { success: false, status: 404, error: { message: 'Rate not found' } };
      const action = parts[5];
      if (action === 'archive' && method === 'POST') {
        ratesStore[idx] = { ...ratesStore[idx], status: 'ARCHIVED', updated_at: nowIso };
        saveStore('rates', ratesStore);
        return { success: true, data: ratesStore[idx] };
      }
      if (!action && (method === 'PUT' || method === 'PATCH')) {
        const body = readBody();
        Object.keys(body).forEach((k) => { if (body[k] === '' || body[k] == null) delete body[k]; });
        ratesStore[idx] = normalizeRate({ ...ratesStore[idx], ...body, id: rateId, updated_at: nowIso });
        saveStore('rates', ratesStore);
        return { success: true, data: ratesStore[idx] };
      }
      const rate = ratesStore[idx];
      if (action === 'pricing') {
        const charges = rate.charges || [];
        const extra = charges.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
        return { success: true, data: { rate_id: rate.id, base_amount: rate.base_amount, currency: rate.currency, charges, total_amount: (Number(rate.base_amount) || 0) + extra } };
      }
      if (action === 'versions' || action === 'history') return { success: true, data: [] };
      if (!action) {
        const { status, days } = rateStatus(rate);
        return { success: true, data: { ...rate, status, days_until_expiry: days } };
      }
      return { success: true, data: [] };
    }

    // Rate contracts, spot requests, lifecycle and carrier search have no sample data in demo mode.
    if (/summary$/.test(cleanPath)) return { success: true, data: {} };
    return { success: true, data: [] };
  }

  // ── Contracts Endpoints ─────────────────────────────────────────────────────
  // ── Contracts Endpoints ─────────────────────────────────────────────────────
  if (cleanPath.startsWith('/api/v1/contracts')) {
    const searchParams = new URLSearchParams(path.split('?')[1] || '');
    const body = (() => {
      try { return typeof opts.body === 'string' ? JSON.parse(opts.body) : (opts.body || {}); } catch { return {}; }
    })();

    if (cleanPath === '/api/v1/contracts/overview' || cleanPath.startsWith('/api/v1/contracts/overview')) {
      const overviewObj = contractOverview(contractsStore);
      return {
        success: true,
        data: overviewObj,
        ...overviewObj,
      };
    }

    if (cleanPath.includes('/lifecycle/attention')) {
      return { success: true, data: [] };
    }

    if (cleanPath.includes('/lifecycle/evaluate')) {
      return { success: true, message: 'Contract lifecycle evaluated successfully' };
    }

    const parts = cleanPath.split('/');
    if (parts[4] && !isNaN(parseInt(parts[4], 10))) {
      const contractId = parseInt(parts[4], 10);
      let contract = contractsStore.find((c) => c.id === contractId);
      const subRoute = parts[5];

      // Handle archive action: POST /api/v1/contracts/:id/archive
      if (subRoute === 'archive' && method === 'POST') {
        if (contract) {
          contract.status = 'ARCHIVED';
          contract.archived_at = new Date().toISOString();
          contract.updated_at = new Date().toISOString();
          saveStore('contracts', contractsStore);
        }
        return { success: true, message: 'Contract archived successfully' };
      }

      // Handle update: PUT /api/v1/contracts/:id
      if (method === 'PUT' && !subRoute) {
        if (contract) {
          Object.assign(contract, body, {
            updated_at: new Date().toISOString(),
          });
          saveStore('contracts', contractsStore);
        }
        return { success: true, data: contract, ...contract };
      }

      if (!contract) {
        contract = contractsStore[0] || {};
      }

      if (subRoute === 'lifecycle') {
        return {
          success: true,
          data: [
            {
              id: 1,
              event_type: 'CREATED',
              description: `Contract ${contract.contract_reference || ''} registered`,
              performed_by: contract.owner || 'System',
              created_at: contract.created_at || '2026-01-01T00:00:00Z',
            },
            {
              id: 2,
              event_type: 'ACTIVATED',
              description: 'Commercial terms validated and activated',
              performed_by: contract.owner || 'System',
              created_at: contract.effective_date || '2026-01-01T00:00:00Z',
            },
          ],
        };
      }
      if (subRoute === 'relationship-summary') {
        return {
          success: true,
          data: {
            active_shipments: 4,
            volume_teu: contract.utilized_teus || 120,
            spend: contract.total_value || contract.contract_value || 500000,
            relationships: {
              active_links: [],
              total_count: 0,
              by_type: {},
            },
          },
        };
      }
      if (subRoute === 'link-history' || subRoute === 'links') {
        return { success: true, data: [] };
      }
      if (subRoute === 'risks') {
        return { success: true, data: [] };
      }
      if (subRoute === 'renewal') {
        return { success: true, data: { status: 'ON_SCHEDULE', target_date: contract.expiry_date } };
      }
      if (subRoute === 'commercial-impact') {
        return { success: true, data: { penalty_risk: 0, compliance_score: 98 } };
      }
      if (subRoute === 'versions') {
        return {
          success: true,
          data: [{ version_number: 1, created_at: contract.created_at, effective_date: contract.effective_date, status: 'EFFECTIVE' }],
        };
      }
      if (subRoute === 'amendments') {
        return { success: true, data: [] };
      }
      if (subRoute === 'documents') {
        return {
          success: true,
          data: [
            {
              id: `doc-${contract.id}-1`,
              document_name: `${contract.contract_reference || 'Contract'}_Master_Agreement.pdf`,
              document_type: 'MASTER_AGREEMENT',
              file_size_bytes: 245800,
              created_at: contract.created_at || new Date().toISOString(),
              status: 'CONFIRMED',
            },
          ],
        };
      }

      return { success: true, data: contract, ...contract };
    }

    // Handle contract creation: POST /api/v1/contracts
    if (method === 'POST') {
      const newId = Date.now();
      const newContract = {
        id: newId,
        contract_reference: body.contract_reference || `CNT-2026-${String(newId).slice(-4)}`,
        contract_name: body.contract_name || 'Untitled Contract',
        contract_type: body.contract_type || 'CARRIER_AGREEMENT',
        party_id: body.party_id || 1,
        party_name: body.party_name || 'Counterparty',
        transport_mode: body.transport_mode || 'OCEAN',
        status: body.status || 'DRAFT',
        currency: body.currency || 'USD',
        contract_value: Number(body.contract_value) || 0,
        effective_date: body.effective_date || new Date().toISOString().split('T')[0],
        expiry_date: body.expiry_date || '',
        owner: body.owner || 'Contract Owner',
        description: body.description || '',
        notes: body.notes || '',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      contractsStore.unshift(newContract);
      saveStore('contracts', contractsStore);
      return { success: true, data: newContract, ...newContract };
    }

    // GET /api/v1/contracts with filtering
    let filtered = contractsStore.filter((c) => {
      const isArchived = c.archived_at || c.status === 'ARCHIVED';
      const statusParam = searchParams.get('status');
      if (statusParam === 'ARCHIVED') return isArchived;
      if (!searchParams.get('include_archived') && isArchived) return false;
      return true;
    });

    const search = (searchParams.get('search') || '').toLowerCase().trim();
    if (search) {
      filtered = filtered.filter(
        (c) =>
          (c.contract_name || '').toLowerCase().includes(search) ||
          (c.contract_reference || '').toLowerCase().includes(search) ||
          (c.party_name || '').toLowerCase().includes(search)
      );
    }

    const categoryParam = searchParams.get('contract_type') || searchParams.get('category');
    if (categoryParam && categoryParam !== 'ALL') {
      filtered = filtered.filter((c) => {
        const type = (c.contract_type || '').toUpperCase();
        if (type === categoryParam.toUpperCase()) return true;
        if (categoryParam === 'CUSTOMER' || categoryParam === 'CUSTOMER_SLA') {
          return type.includes('CUSTOMER') || type.includes('SLA') || type.includes('CLIENT');
        }
        if (categoryParam === 'CARRIER' || categoryParam === 'CARRIER_AGREEMENT') {
          return type.includes('CARRIER') || type.includes('MSA') || type.includes('LINE');
        }
        if (categoryParam === 'VENDOR' || categoryParam === 'VENDOR_CONTRACT') {
          return type.includes('VENDOR') || type.includes('DRAYAGE') || type.includes('PARTNER');
        }
        return type.includes(categoryParam);
      });
    }

    const statusFilter = searchParams.get('status');
    if (statusFilter && statusFilter !== 'ALL') {
      filtered = filtered.filter((c) => effectiveContractStatus(c) === statusFilter.toUpperCase());
    }
    filtered = filtered.map((c) => ({ ...c, status: effectiveContractStatus(c) === 'ARCHIVED' ? c.status : effectiveContractStatus(c) }));

    const modeFilter = searchParams.get('transport_mode');
    if (modeFilter && modeFilter !== 'ALL') {
      filtered = filtered.filter((c) => (c.transport_mode || '').toUpperCase() === modeFilter.toUpperCase());
    }

    return {
      success: true,
      data: filtered,
      contracts: filtered,
      total: filtered.length,
      total_count: filtered.length,
    };
  }

  // Files attached to an RFQ or a shipment are stored like any company document.
  if ((cleanPath === '/api/v1/rfq-files' || cleanPath === '/api/v1/shipment-files') && method === 'POST') {
    return handleMockRequest('/api/v1/documents/upload', opts);
  }

  // ── Documents Endpoints ─────────────────────────────────────────────────────
  if (cleanPath.startsWith('/api/v1/documents')) {
    const parts = cleanPath.split('/');
    const docId = parts[4] && !isNaN(parseInt(parts[4], 10)) ? parseInt(parts[4], 10) : null;
    const isDownload = cleanPath.endsWith('/download');

    // 1. Download Document as PDF: GET /api/v1/documents/:id/download
    if (isDownload) {
      const doc = documentsStore.find((d) => d.id === docId || String(d.id) === String(docId));
      if (!doc) return { success: false, status: 404, error: { message: 'Document not found.' } };
      
      // Enforce CMA CGM & Carrier MBL access restrictions for customer/external roles
      const userRole = (opts?.headers?.['X-User-Role'] || opts?.userRole || DEMO_USER?.role?.name || '').toUpperCase();
      const isMbl = doc.doc_type === 'MBL' || doc.file_name?.toLowerCase().includes('mbl') || doc.title?.toLowerCase().includes('master');
      if (isMbl && (userRole === 'SHIPPER' || userRole === 'CONSIGNEE' || userRole === 'CUSTOMER')) {
        return {
          success: false,
          status: 403,
          code: 'RESTRICTED_ACCESS',
          error: '403 Forbidden: Master Bill of Lading (MBL) contains confidential carrier service terms and is restricted to forwarder operations staff under CMA CGM agreements.',
        };
      }

      return buildLogisticsDocumentPdfBlob(doc);
    }

    // 2. Update Document / Draft: PATCH or PUT /api/v1/documents/:id
    if ((method === 'PATCH' || method === 'PUT') && docId) {
      let payload = {};
      try {
        payload = typeof opts.body === 'string' ? JSON.parse(opts.body) : (opts.body || {});
      } catch {}

      const idx = documentsStore.findIndex((d) => d.id === docId || String(d.id) === String(docId));
      if (idx === -1) return { success: false, status: 404, error: { message: 'Document not found.' } };
      if (cleanPath.endsWith('/status') && !['VERIFIED', 'REQUIRES_ATTENTION', 'PENDING_VERIFICATION'].includes(String(payload.status || '').toUpperCase())) {
        return { success: false, status: 400, error: { message: 'Status must be VERIFIED, REQUIRES_ATTENTION or PENDING_VERIFICATION.' } };
      }
      if (idx !== -1) {
        documentsStore[idx] = {
          ...documentsStore[idx],
          ...payload,
          updated_at: new Date().toISOString(),
        };
        saveStore('documents', documentsStore);
        return { success: true, data: documentsStore[idx], document: documentsStore[idx] };
      }
    }

    // 3. Upload / Create Document: POST /api/v1/documents or sub-endpoints
    if (method === 'POST') {
      let payload = {};
      if (opts?.body) {
        if (typeof opts.body === 'string') {
          try { payload = JSON.parse(opts.body); } catch {}
        } else if (opts.body instanceof FormData) {
          try {
            const f = opts.body.get('file');
            const num = (k) => (opts.body.get(k) ? parseInt(opts.body.get(k), 10) : null);
            let formData = {};
            try { formData = JSON.parse(opts.body.get('form_data') || '{}'); } catch { formData = {}; }
            const st = String(opts.body.get('status') || '').toUpperCase();
            payload = {
              ...formData,
              title: opts.body.get('title') || formData.title,
              doc_type: opts.body.get('doc_type'),
              status: st === 'DRAFT' || st === 'ISSUED' ? st : 'PENDING_VERIFICATION',
              file_name: f?.name || formData.file_name,
              original_file_name: f?.name || formData.file_name,
              file_size: f?.size || null,
              mime_type: f?.type || null,
              extracted_data: formData,
              shipment_id: num('shipment_id'),
              customer_id: num('customer_id'),
              lead_id: num('lead_id'),
              booking_id: num('booking_id'),
            };
          } catch {}
        } else {
          payload = opts.body;
        }
      }

      // Infer doc_type from cleanPath if not explicitly in body
      let inferredType = 'HBL';
      if (cleanPath.includes('shipping-instructions')) inferredType = 'SHIPPING_INSTRUCTIONS';
      else if (cleanPath.includes('arrival-notice')) inferredType = 'ARRIVAL_NOTICE';
      else if (cleanPath.includes('delivery-order')) inferredType = 'DELIVERY_ORDER';
      else if (cleanPath.includes('/hbl')) inferredType = 'HBL';
      else if (cleanPath.includes('packing-list')) inferredType = 'PACKING_LIST';

      const type = payload.doc_type || payload.type || inferredType;

      // Auto-resolve lineage from linked shipment if available
      if (payload.shipment_id) {
        const shp = shipmentsStore.find((s) => s.id === payload.shipment_id || String(s.id) === String(payload.shipment_id));
        if (shp) {
          payload.shipment_number = payload.shipment_number || shp.shipment_number;
          payload.customer_id = payload.customer_id || shp.customer_id;
          payload.customer_name = payload.customer_name || shp.customer_name;
          payload.booking_id = payload.booking_id || shp.booking_id;
        }
      }

      // Idempotency: Update existing document of the same type for this shipment/booking
      const existingIdx = documentsStore.findIndex(
        (d) =>
          d.doc_type === type &&
          ((payload.shipment_id && (d.shipment_id === payload.shipment_id || String(d.shipment_id) === String(payload.shipment_id))) ||
           (payload.booking_id && (d.booking_id === payload.booking_id || String(d.booking_id) === String(payload.booking_id))) ||
           (payload.document_number && d.document_number === payload.document_number))
      );

      if (existingIdx !== -1) {
        documentsStore[existingIdx] = {
          ...documentsStore[existingIdx],
          ...payload,
          doc_type: type,
          status: payload.status || documentsStore[existingIdx].status || 'PENDING_VERIFICATION',
          updated_at: new Date().toISOString(),
        };
        saveStore('documents', documentsStore);
        return { success: true, data: documentsStore[existingIdx], document: documentsStore[existingIdx], updated_existing: true };
      }

      const nextId = documentsStore.length > 0 ? Math.max(...documentsStore.map((d) => d.id || 0)) + 1 : 511;
      const docNum = payload.document_number || `${type}-2026-${String(nextId).padStart(3, '0')}`;
      const newDoc = {
        ...payload,
        id: nextId,
        document_number: docNum,
        doc_type: type,
        title: payload.title || payload.name || `${type} Document`,
        file_name: payload.file_name || `${type}_${docNum}.pdf`,
        status: payload.status || 'PENDING_VERIFICATION',
        shipment_id: payload.shipment_id || null,
        customer_id: payload.customer_id || null,
        created_at: payload.created_at || new Date().toISOString(),
      };
      documentsStore.unshift(newDoc);
      saveStore('documents', documentsStore);
      return { success: true, data: newDoc, document: newDoc };
    }

    // 4. Delete Document: DELETE /api/v1/documents/:id
    if (method === 'DELETE' && docId) {
      documentsStore = documentsStore.filter((d) => d.id !== docId && String(d.id) !== String(docId));
      saveStore('documents', documentsStore);
      return { success: true, message: 'Document deleted successfully' };
    }

    // 4. Single Document Detail: GET /api/v1/documents/:id
    if (docId) {
      const found = documentsStore.find((d) => d.id === docId || String(d.id) === String(docId));
      if (found) {
        return { success: true, data: found, document: found };
      }
    }

    // 5. List Documents: GET /api/v1/documents
    return {
      success: true,
      data: documentsStore,
      documents: documentsStore,
      total: documentsStore.length,
      total_count: documentsStore.length,
    };
  }

  // ── Recommendations Endpoints ───────────────────────────────────────────────
  if (cleanPath.startsWith('/api/v1/recommendations')) {
    const recStats = {
      total_pending: recommendationsStore.filter((r) => r.status === 'PENDING').length,
      high_impact: recommendationsStore.filter((r) => r.priority === 'HIGH').length,
      resolved_today: 8,
      stats: {
        total_pending: recommendationsStore.filter((r) => r.status === 'PENDING').length,
        high_impact: recommendationsStore.filter((r) => r.priority === 'HIGH').length,
        resolved_today: 8,
      },
    };
    if (cleanPath.includes('/stats')) {
      return {
        success: true,
        data: recStats,
        stats: recStats,
      };
    }
    return {
      success: true,
      data: {
        recommendations: recommendationsStore,
        stats: recStats,
        pagination: { page: 1, limit: 10, total: recommendationsStore.length, total_pages: 1 },
      },
      recommendations: recommendationsStore,
      stats: recStats,
      pagination: { page: 1, limit: 10, total: recommendationsStore.length, total_pages: 1 },
    };
  }

  // ── Approvals Endpoints (same rules as internal/approvals) ────────────────
  if (cleanPath.startsWith('/api/v1/approvals')) {
    const readBody = () => {
      try { return typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {}; } catch { return {}; }
    };
    const me = { id: DEMO_USER.id, name: DEMO_USER.full_name };
    const notFound = { success: false, status: 404, error: { message: 'That request was not found.' } };
    const refuse = (message, status = 409) => ({ success: false, status, error: { message } });

    if (cleanPath === '/api/v1/approvals/stats') {
      const data = approvalStats(approvalsStore);
      return { success: true, data, ...data };
    }

    const parts = cleanPath.split('/');
    const approvalId = parseInt(parts[4], 10);
    if (!Number.isNaN(approvalId)) {
      const app = approvalsStore.find((a) => a.id === approvalId);
      if (!app) return notFound;
      const subRoute = parts[5];
      const action = { approve: 'approve', reject: 'reject', return: 'return', cancel: 'cancel' }[subRoute];
      if (method === 'POST' && action) {
        const body = readBody();
        const result = decideApproval(app, action, { me, reason: body.reason || '', notes: body.notes || '' });
        if (result.error) return refuse(result.error, result.error === 'Add a reason.' ? 400 : 409);
        approvalsStore = approvalsStore.map((a) => (a.id === approvalId ? result.item : a));
        saveStore(APPROVALS_STORE_KEY, approvalsStore);
        return { success: true, data: result.item };
      }
      if (method === 'POST' && subRoute === 'retry-execution') {
        return refuse('Only actions that failed can be retried.', 400);
      }
      if (subRoute === 'preview') {
        return {
          success: true,
          data: {
            approval_id: app.id,
            action_description: app.title,
            requested_by: app.requested_by_name,
            reason: app.description || '',
            evidence: app.evidence || '',
            expected_impact: app.impact_summary || '',
          },
        };
      }
      if (subRoute === 'history' || subRoute === 'audit') {
        const steps = [{ id: 1, decision: 'SUBMITTED', actor_name: app.requested_by_name, created_at: app.created_at }];
        if (app.approved_at) steps.push({ id: 2, decision: 'APPROVED', actor_name: app.approved_by, created_at: app.approved_at });
        if (app.rejected_at) steps.push({ id: 2, decision: 'REJECTED', actor_name: app.rejected_by, reason: app.rejection_reason, created_at: app.rejected_at });
        if (app.returned_at) steps.push({ id: 2, decision: 'RETURNED', actor_name: app.returned_by, reason: app.returned_reason, created_at: app.returned_at });
        if (app.cancelled_at) steps.push({ id: 2, decision: 'CANCELLED', actor_name: app.cancelled_by, created_at: app.cancelled_at });
        return { success: true, data: steps };
      }
      if (subRoute === 'execution-status') {
        return { success: true, data: { status: app.execution_status || 'NOT_STARTED' } };
      }
      if (subRoute === 'recommendation' || subRoute === 'source-record') {
        return { success: true, data: { resolved: false, message: 'No linked record.' } };
      }
      return { success: true, data: app };
    }

    if (method === 'POST' && (cleanPath === '/api/v1/approvals' || cleanPath === '/api/v1/approvals/')) {
      const body = readBody();
      if (!String(body.title || '').trim()) return refuse('Add a title for the request.', 400);
      const category = String(body.category || 'DOCUMENTS').toUpperCase();
      const id = Math.max(900, ...approvalsStore.map((a) => a.id)) + 1;
      const item = {
        id,
        request_code: `${category.slice(0, 3)}-APP-${id}`,
        title: body.title.trim(),
        description: body.description || '',
        category,
        type: body.type || 'General Approval',
        status: 'Pending',
        priority: String(body.priority || 'MEDIUM').toUpperCase(),
        requested_by_id: me.id,
        requested_by_name: me.name,
        department: body.department || '',
        customer_name: body.customer_name || '',
        related_ref: body.related_ref || '',
        risk_level: 'MEDIUM',
        actor_type: 'USER',
        execution_status: 'NOT_STARTED',
        due_date: body.due_date || null,
        created_at: new Date().toISOString(),
      };
      approvalsStore = [item, ...approvalsStore];
      saveStore(APPROVALS_STORE_KEY, approvalsStore);
      return { success: true, status: 201, data: item };
    }

    return { success: true, data: approvalsStore, total: approvalsStore.length };
  }

  // ── Notifications & Escalation Center Endpoints ────────────────────────────
  if (cleanPath.startsWith('/api/v1/notifications')) {
    const subPath = cleanPath.replace('/api/v1/notifications', '');
    // Alerts follow the records: an invoice that is paid, an approval that is
    // decided or a shipment that is fine again no longer raises one.
    {
      const fresh = buildAlerts({ invoices: invoicesStore, approvals: approvalsStore, shipments: shipmentsStore }, effectiveInvoiceStatus);
      const nextId = Math.max(0, ...notificationsStore.map((n) => Number(n.id) || 0)) + 1;
      notificationsStore = mergeAlerts(notificationsStore, fresh, nextId).alerts;
      saveStore('notifications_v2', notificationsStore);
    }
    const visible = notificationsStore.filter((n) => !n.is_dismissed);

    if (subPath === '/stats') {
      const total = visible.length;
      const unread = visible.filter((n) => !n.is_read).length;
      const actionReq = visible.filter((n) => n.action_required).length;
      const escalated = visible.filter((n) => n.is_escalated).length;
      const critical = visible.filter((n) => n.severity === 'CRITICAL').length;
      return {
        success: true,
        data: {
          total,
          unread,
          action_required: actionReq,
          escalated,
          critical_count: critical,
          critical,
        },
      };
    }

    if (subPath === '/unread-count') {
      const count = visible.filter((n) => !n.is_read).length;
      return {
        success: true,
        count,
        data: { count },
      };
    }

    if (subPath === '/escalations') {
      const escalations = notificationsStore
        .filter((n) => n.is_escalated)
        .map((n) => ({
          id: n.id,
          notification_id: n.id,
          title: n.title,
          message: n.message,
          escalation_level: n.escalation_level || 1,
          severity: n.severity,
          source_module: n.source_module,
          action_url: n.action_url,
          created_at: n.created_at,
          sla_breached: true,
        }));
      return {
        success: true,
        data: escalations,
        total: escalations.length,
      };
    }

    if (subPath === '/preferences') {
      if (method === 'PUT') {
        let body = {};
        try {
          body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body || {};
        } catch {}
        return {
          success: true,
          data: {
            email_enabled: true,
            sms_enabled: false,
            in_app_enabled: true,
            urgent_only: false,
            auto_escalation: true,
            ...body,
          },
        };
      }
      return {
        success: true,
        data: {
          email_enabled: true,
          sms_enabled: false,
          in_app_enabled: true,
          urgent_only: false,
          auto_escalation: true,
        },
      };
    }

    if (subPath === '/read-all') {
      notificationsStore.forEach((n) => {
        n.is_read = true;
      });
      saveStore('notifications_v2', notificationsStore);
      return { success: true, updated: visible.length };
    }

    if (subPath === '/evaluate') {
      return { status: 'success', created_count: 0 };
    }

    // Specific notification action endpoints: /:id/read, /:id/unread, /:id/dismiss, /:id/acknowledge, /:id/snooze, etc.
    const notifMatch = subPath.match(/^\/(\d+)(?:\/(.*))?$/);
    if (notifMatch) {
      const notifId = parseInt(notifMatch[1], 10);
      const action = notifMatch[2];
      const notif = notificationsStore.find((n) => n.id === notifId);

      if (action === 'read') {
        if (notif) notif.is_read = true;
        saveStore('notifications_v2', notificationsStore);
        return { success: true, data: notif };
      }

      if (action === 'unread') {
        if (notif) notif.is_read = false;
        saveStore('notifications_v2', notificationsStore);
        return { success: true, data: notif };
      }

      if (action === 'dismiss') {
        // Kept as dismissed, so the alert does not come back on the next check.
        if (notif) { notif.is_dismissed = true; notif.status = 'DISMISSED'; }
        saveStore('notifications_v2', notificationsStore);
        return { success: true };
      }

      if (action === 'acknowledge') {
        if (notif) {
          notif.is_acknowledged = true;
          notif.is_read = true;
          notif.delivery_status = 'ACKNOWLEDGED';
          notif.acknowledged_by = 'You';
        }
        saveStore('notifications_v2', notificationsStore);
        return { success: true, data: notif };
      }

      if (action === 'snooze') {
        if (notif) { notif.is_snoozed = true; notif.delivery_status = 'SNOOZED'; }
        saveStore('notifications_v2', notificationsStore);
        return { success: true, data: notif };
      }

      if (action === 'analyze-ai') {
        // No AI assistant in the demo; the server answers the same when it's off.
        return { success: false, status: 503, error: { message: 'The AI assistant is not available right now.' } };
      }

      if (action === 'generate-draft') {
        return {
          success: true,
          data: {
            draft_subject: `Action Required: ${notif?.title || 'Operational Notification'}`,
            draft_body: `Dear Team,\n\nPlease review the pending event for reference ${notif?.source_record_id || 'N/A'}.\n\nMessage: ${notif?.message || ''}\n\nBest regards,\nLogistics Operations Desk`,
          },
        };
      }

      if (!action) {
        return notif ? { success: true, data: notif } : { success: false, status: 404, error: { message: 'Notification not found.' } };
      }
    }

    // List notifications endpoint with query parameters
    const queryParams = new URLSearchParams(path.includes('?') ? path.split('?')[1] : '');
    const severityParam = queryParams.get('severity');
    const moduleParam = queryParams.get('module');
    const isReadParam = queryParams.get('is_read');
    const actionRequiredParam = queryParams.get('action_required');
    const isEscalatedParam = queryParams.get('is_escalated');
    const deliveryParam = queryParams.get('delivery_status');
    const searchParam = queryParams.get('search');
    const pageParam = Math.max(1, parseInt(queryParams.get('page') || '1', 10));
    const pageSizeParam = Math.max(1, parseInt(queryParams.get('page_size') || '50', 10));

    let filtered = [...visible];

    if (severityParam && severityParam !== 'ALL') {
      filtered = filtered.filter((n) => (n.severity || '').toUpperCase() === severityParam.toUpperCase());
    }

    if (moduleParam && moduleParam !== 'ALL') {
      filtered = filtered.filter((n) => (n.source_module || '').toUpperCase() === moduleParam.toUpperCase());
    }

    if (isReadParam !== null && isReadParam !== undefined && isReadParam !== '') {
      const readBool = isReadParam === 'true';
      filtered = filtered.filter((n) => Boolean(n.is_read) === readBool);
    }

    if (actionRequiredParam === 'true') {
      filtered = filtered.filter((n) => Boolean(n.action_required));
    }

    if (isEscalatedParam === 'true') {
      filtered = filtered.filter((n) => Boolean(n.is_escalated));
    }

    if (deliveryParam && deliveryParam !== 'ALL') {
      filtered = filtered.filter((n) => (n.delivery_status || '').toUpperCase() === deliveryParam.toUpperCase());
    }

    if (searchParam) {
      const s = searchParam.toLowerCase();
      filtered = filtered.filter(
        (n) =>
          (n.title || '').toLowerCase().includes(s) ||
          (n.message || '').toLowerCase().includes(s) ||
          String(n.source_record_id || '').toLowerCase().includes(s) ||
          (n.group_key || '').toLowerCase().includes(s)
      );
    }

    const startIndex = (pageParam - 1) * pageSizeParam;
    const paginated = filtered.slice(startIndex, startIndex + pageSizeParam);

    return {
      success: true,
      data: paginated,
      total: filtered.length,
      page: pageParam,
      page_size: pageSizeParam,
      total_pages: Math.ceil(filtered.length / pageSizeParam) || 1,
    };
  }

  // ── AI Workforce, Health & Integrations ──────────────────────────────────────
  if (cleanPath.includes('/monitoring/health')) {
    return {
      success: true,
      data: {
        status: 'HEALTHY',
        subsystems: {
          database: 'UP',
          rate_engine: 'UP',
          carrier_gateway: 'UP',
          ai_workforce: 'UP',
        },
      },
    };
  }

  if (cleanPath.includes('/ai/workforce-summary') || cleanPath.includes('/workforce/summary')) {
    return {
      success: true,
      data: {
        active_agents: 6,
        total_tasks_today: 142,
        success_rate: 98.6,
        health: 'OPTIMAL',
      },
    };
  }

  if (cleanPath.startsWith('/api/v1/integrations')) {
    // Same shape as the server. No outside service is switched on in the demo
    // (the old reply had other field names, so the page showed "Timeout s",
    // and its message logs listed the same five gateways as if they were messages).
    if (cleanPath === '/api/v1/integrations/status') {
      const off = (type, provider) => ({ type, provider, is_enabled: false, status: 'DISABLED', has_secret: false, timeout_sec: 15, max_retries: 3, health_message: 'Not switched on in the demo.' });
      return { success: true, data: [off('SMS', 'TWILIO'), off('EMAIL', 'AWS_SES'), off('CARRIER_TRACKING', 'MAERSK_API'), off('CARRIER_TRACKING', 'MSC_API'), off('STORAGE', 'AWS_S3'), off('TEXTRACT', 'AWS_TEXTRACT'), off('WEBHOOK', 'GENERIC')] };
    }
    if (method === 'GET') return { success: true, data: [] };
    return { success: false, status: 503, error: { message: 'Outside services are not available in the demo.' } };
  }

  // ── Roles, Stats & Permissions ─────────────────────────────────────────────
  if (cleanPath === '/api/v1/roles/stats' || cleanPath === '/api/v1/roles/stats/') {
    return {
      success: true,
      data: {
        total_roles: rolesStore.length,
        custom_roles: rolesStore.filter(r => !['SUPER_ADMIN', 'ADMIN'].includes(r.name)).length,
        active_members: 5,
        system_coverage: 100,
        total_permissions: 40,
        role_counts: rolesStore.map(r => ({ role: r.name, role_id: r.id, count: 1 })),
      },
      total_roles: rolesStore.length,
      total_permissions: 40,
      active_members: 5,
      system_coverage: 100,
    };
  }

  if (cleanPath.includes('/api/v1/roles/') && cleanPath.endsWith('/permissions')) {
    const roleId = parseInt(cleanPath.split('/api/v1/roles/')[1].split('/permissions')[0], 10);
    const resources = ['COMPANIES', 'LEADS', 'OPPORTUNITIES', 'RFQS', 'OUTREACH', 'SHIPMENTS', 'DOCUMENTS', 'FINANCE', 'USERS', 'SETTINGS'];
    const actions = ['CREATE', 'READ', 'UPDATE', 'DELETE'];
    const allPerms = [];
    resources.forEach(res => actions.forEach(act => allPerms.push({ resource: res, action: act })));

    if (method === 'PUT') {
      let body = {};
      try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : (opts.body || {}); } catch {}
      return {
        success: true,
        message: 'Permissions updated successfully',
        data: {
          role_id: roleId,
          permissions: body.permissions || [],
        },
        permissions: body.permissions || [],
      };
    }

    const rolePerms = roleId === 1 ? allPerms : allPerms.filter((_, idx) => idx % (roleId === 2 ? 2 : (roleId === 3 ? 3 : 4)) === 0);
    return {
      success: true,
      data: {
        role_id: roleId,
        permissions: rolePerms,
      },
      permissions: rolePerms,
    };
  }

  if (cleanPath.startsWith('/api/v1/roles/') && (method === 'PUT' || method === 'PATCH')) {
    const roleId = parseInt(cleanPath.split('/api/v1/roles/')[1], 10);
    let body = {};
    try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : (opts.body || {}); } catch {}
    rolesStore = rolesStore.map(r => r.id === roleId ? { ...r, ...body } : r);
    saveStore('roles', rolesStore);
    return {
      success: true,
      message: 'Role updated successfully',
      data: rolesStore.find(r => r.id === roleId),
    };
  }

  if (cleanPath.startsWith('/api/v1/roles/') && method === 'DELETE') {
    const roleId = parseInt(cleanPath.split('/api/v1/roles/')[1], 10);
    rolesStore = rolesStore.filter(r => r.id !== roleId);
    saveStore('roles', rolesStore);
    return {
      success: true,
      message: 'Role deleted successfully',
    };
  }

  if (cleanPath === '/api/v1/roles' || cleanPath === '/api/v1/roles/') {
    if (method === 'POST') {
      let body = {};
      try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : (opts.body || {}); } catch {}
      const newRole = {
        id: Date.now(),
        name: body.name || 'CUSTOM_ROLE',
        display_name: body.name || 'Custom Role',
        description: body.description || '',
        permission_count: Array.isArray(body.permissions) ? body.permissions.length : 12,
        is_system: false,
      };
      rolesStore = [...rolesStore, newRole];
      saveStore('roles', rolesStore);
      return {
        success: true,
        message: 'Role created successfully',
        data: newRole,
      };
    }
    return {
      success: true,
      data: rolesStore,
    };
  }

  if (cleanPath.startsWith('/api/v1/audit-logs') || cleanPath.startsWith('/api/v1/audit')) {
    // Same shape as the server (the old entries had other field names, so the
    // page showed "Unknown User", module "General" and result "Failed").
    const entry = (id, created_at, action, module, resource_type, resource_name, description, actor_name = 'Varun Kanade', actor_role = 'SUPER_ADMIN') => ({
      id, org_id: 1, actor_id: actor_name === 'Varun Kanade' ? 1 : 2, actor_type: 'USER', actor_name, actor_role,
      action, module, resource_type, resource_id: resource_name, resource_name, description, result: 'SUCCESS', created_at,
    });
    const logs = [
      entry(4, '2026-10-23T11:00:00Z', 'APPROVE', 'QUOTATIONS', 'QUOTATION', 'QT-2026-DEV-AIR-01', 'Approved quotation QT-2026-DEV-AIR-01'),
      entry(3, '2026-10-22T09:15:00Z', 'CREATE', 'RFQS', 'RFQ', 'RFQ-2026-DEV-003', 'Created RFQ RFQ-2026-DEV-003', 'Priya Sharma', 'SALES'),
      entry(2, '2026-10-21T10:30:00Z', 'CREATE', 'SHIPMENTS', 'SHIPMENT', 'SH-2026-DEV-001', 'Created shipment SH-2026-DEV-001'),
      entry(1, '2026-10-20T08:00:00Z', 'UPDATE', 'SETTINGS', 'ORGANIZATION', 'Company profile', 'Updated the company profile'),
    ];
    const idMatch = cleanPath.match(/\/api\/v1\/audit-logs\/(\d+)$/);
    if (idMatch) {
      const log = logs.find((l) => l.id === Number(idMatch[1]));
      return log ? { success: true, data: log } : { success: false, status: 404, error: { message: 'Audit entry not found.' } };
    }
    const q = new URL('http://demo' + path).searchParams;
    const limit = Math.max(1, Number(q.get('limit')) || 20);
    const page = Math.max(1, Number(q.get('page')) || 1);
    let rows = logs;
    if (q.get('module')) rows = rows.filter((l) => l.module === q.get('module'));
    if (q.get('action')) rows = rows.filter((l) => l.action === q.get('action'));
    return { items: rows.slice((page - 1) * limit, page * limit), total: rows.length, page, limit, total_pages: Math.max(1, Math.ceil(rows.length / limit)) };
  }

  if (cleanPath.startsWith('/api/v1/company') || cleanPath.startsWith('/api/v1/organizations/profile')) {
    if (method === 'PUT' || method === 'POST') {
      let body = {};
      try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : (opts.body || {}); } catch {}
      orgProfileStore = { ...orgProfileStore, ...body };
      saveStore('org_profile', orgProfileStore);
      return {
        success: true,
        message: 'Profile updated successfully',
        data: orgProfileStore,
        ...orgProfileStore,
      };
    }
    return {
      success: true,
      data: orgProfileStore,
      ...orgProfileStore,
    };
  }

  if (cleanPath.startsWith('/api/v1/organizations/notifications')) {
    if (method === 'PUT' || method === 'POST') {
      let body = {};
      try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : (opts.body || {}); } catch {}
      notificationsConfigStore = { ...notificationsConfigStore, ...body };
      saveStore('notifications_config', notificationsConfigStore);
      return { success: true, data: notificationsConfigStore };
    }
    return { success: true, data: notificationsConfigStore };
  }

  // ── Carrier Integrations & Providers ───────────────────────────────────────
  if (cleanPath.startsWith('/api/v1/carrier-providers')) {
    return {
      success: true,
      data: [
        { id: 1, name: 'Maersk Line', scac: 'MAEU', mode: 'OCEAN', capabilities: ['TRACKING', 'BOOKING', 'SCHEDULES', 'DOCUMENTS'] },
        { id: 2, name: 'MSC Mediterranean', scac: 'MSCU', mode: 'OCEAN', capabilities: ['TRACKING', 'BOOKING', 'SCHEDULES'] },
        { id: 3, name: 'CMA CGM', scac: 'CMDU', mode: 'OCEAN', capabilities: ['TRACKING', 'BOOKING', 'DOCUMENTS'] },
        { id: 4, name: 'Hapag-Lloyd', scac: 'HLCU', mode: 'OCEAN', capabilities: ['TRACKING', 'BOOKING'] },
        { id: 5, name: 'FedEx Trade Networks', scac: 'FDE', mode: 'AIR', capabilities: ['TRACKING', 'RATES'] },
        { id: 6, name: 'DHL Global Forwarding', scac: 'DHL', mode: 'AIR', capabilities: ['TRACKING', 'RATES', 'BOOKING'] },
      ],
    };
  }

  if (cleanPath.startsWith('/api/v1/carrier-integrations')) {
    if (cleanPath.includes('/toggle') && (method === 'PATCH' || method === 'POST')) {
      const parts = cleanPath.split('/');
      const id = parseInt(parts[parts.length - 2], 10);
      let body = {};
      try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : (opts.body || {}); } catch {}
      carrierIntegrationsStore = carrierIntegrationsStore.map(c => c.id === id ? { ...c, is_active: body.is_active } : c);
      saveStore('carrier_integrations', carrierIntegrationsStore);
      return { success: true, message: 'Carrier updated' };
    }
    if (cleanPath.includes('/sync') && method === 'POST') {
      return { success: true, message: 'Carrier synchronized successfully' };
    }
    if (cleanPath.includes('/test') && method === 'POST') {
      return { success: true, message: 'Connection test passed: 200 OK' };
    }
    if (cleanPath.includes('/health')) {
      return { success: true, data: { status: 'HEALTHY', latency_ms: 124, last_checked: new Date().toISOString() } };
    }
    if (method === 'DELETE') {
      const parts = cleanPath.split('/');
      const id = parseInt(parts[parts.length - 1], 10);
      carrierIntegrationsStore = carrierIntegrationsStore.filter(c => c.id !== id);
      saveStore('carrier_integrations', carrierIntegrationsStore);
      return { success: true, message: 'Carrier removed' };
    }
    if (method === 'POST') {
      let body = {};
      try { body = typeof opts.body === 'string' ? JSON.parse(opts.body) : (opts.body || {}); } catch {}
      const newCarrier = {
        id: Date.now(),
        carrier_name: body.carrier_name || 'Carrier API',
        scac: body.carrier_scac || 'CARRIER',
        mode: body.mode || 'OCEAN',
        connection_status: 'CONNECTED',
        health_state: 'HEALTHY',
        is_active: true,
        last_synced_at: new Date().toISOString(),
        capabilities: body.capabilities || { TRACKING: true, BOOKING: true },
      };
      carrierIntegrationsStore = [...carrierIntegrationsStore, newCarrier];
      saveStore('carrier_integrations', carrierIntegrationsStore);
      return { success: true, message: 'Carrier connected', data: newCarrier };
    }
    // The server's field names (the page read carrier_scac, so codes were blank).
    return {
      success: true,
      data: carrierIntegrationsStore.map((c) => ({ carrier_scac: c.scac, connection_method: 'API', environment: 'PRODUCTION', ...c })),
    };
  }

  // ── Subscriptions & Billing Plans ──────────────────────────────────────────
  if (cleanPath.startsWith('/api/v1/subscription/plans')) {
    // The same plans the server lists (the demo used to show other prices and
    // limits, and marked a made-up "Enterprise" plan as current).
    return [
      {
        "id": 1,
        "name": "Starter",
        "description": "Perfect for small teams getting started.",
        "price_monthly": 99,
        "price_annual": 950.4,
        "features": [
          "Up to 5 team members",
          "AI email processing (500/mo)",
          "Up to 100 RFQs",
          "Up to 100 Shipments",
          "Email support"
        ],
        "limits": {
          "rfqs": 100,
          "shipments": 100,
          "storage_gb": 10,
          "team_members": 5,
          "ai_email_processing": 500,
          "carrier_connections": 1
        },
        "is_active": true
      },
      {
        "id": 2,
        "name": "Growth",
        "description": "Designed for growing freight forwarders.",
        "price_monthly": 299,
        "price_annual": 2870.4,
        "features": [
          "Unlimited team members",
          "AI email processing (2,000/mo)",
          "Up to 300 RFQs",
          "Up to 300 Shipments",
          "Carrier integrations",
          "Advanced reports"
        ],
        "limits": {
          "rfqs": 300,
          "shipments": 300,
          "storage_gb": 100,
          "team_members": -1,
          "ai_email_processing": 2000,
          "carrier_connections": 10
        },
        "is_active": true
      },
      {
        "id": 3,
        "name": "Professional",
        "description": "Advanced features for large teams.",
        "price_monthly": 599,
        "price_annual": 5750.4,
        "features": [
          "Unlimited team members",
          "AI email processing (5,000/mo)",
          "Up to 1,000 RFQs",
          "Up to 1,000 Shipments",
          "Multi-branch support",
          "Priority support"
        ],
        "limits": {
          "rfqs": 1000,
          "shipments": 1000,
          "storage_gb": 500,
          "team_members": -1,
          "ai_email_processing": 5000,
          "carrier_connections": 50
        },
        "is_active": true
      }
    ];
  }

  if (cleanPath.startsWith('/api/v1/subscription/addons/config')) {
    // The same add-ons the server lists.
    return [
      {
        "id": 1,
        "name": "Additional AI Emails",
        "description": "Purchase additional AI email processing capacity.",
        "pricing_model": "per_unit",
        "unit_price": 0.05,
        "is_recurring": true,
        "available_for_plans": []
      },
      {
        "id": 2,
        "name": "Additional Storage",
        "description": "Add 100 GB of extra document storage.",
        "pricing_model": "per_unit",
        "unit_price": 10,
        "is_recurring": true,
        "available_for_plans": []
      },
      {
        "id": 3,
        "name": "Priority Support",
        "description": "Get 24/7 priority support with 1-hour response time.",
        "pricing_model": "flat_fee",
        "unit_price": 49,
        "is_recurring": true,
        "available_for_plans": []
      }
    ];
  }

  if (cleanPath === '/api/v1/subscription' || cleanPath === '/api/v1/subscription/') {
    // Same shape as the server. The demo company has no paid plan; usage is
    // counted from the demo records. (This used to be a different shape with a
    // made-up "Enterprise Tier, $999" plan, and the page crashed on it.)
    const metric = (metric_name, current_usage) => ({ metric_name, current_usage, limit_amount: null, remaining: 0 });
    return {
      success: true,
      data: {
        subscription: null,
        current_plan: null,
        customer: null,
        payment_method: null,
        usage: [
          metric('team_members', 5),
          metric('ai_email_processing', 0),
          metric('rfqs', rfqsStore.length),
          metric('shipments', shipmentsStore.length),
          metric('carrier_connections', carrierIntegrationsStore.length),
          metric('storage_gb', 0),
        ],
        addons: [],
        invoices: [],
      },
    };
  }

  // MSC DCSA Commercial Schedules
  if (cleanPath.startsWith('/api/v1/carriers/msc/commercial-schedules/routes')) {
    const urlObj = new URL('http://dummy' + path);
    const receipt = urlObj.searchParams.get('placeOfReceipt') || 'INNSA';
    const delivery = urlObj.searchParams.get('placeOfDelivery') || 'NLRTM';
    return {
      success: true,
      message: 'MSC routes retrieved successfully',
      data: {
        carrier_code: 'MSC',
        carrier_scac: 'MSCU',
        solutions: [
          {
            solution_id: 'MSC-SOL-001',
            total_transit_time_days: 18,
            number_of_legs: 1,
            place_of_receipt: {
              location: { un_location_code: receipt, location_name: 'Origin Terminal' },
              service_type: 'CY',
            },
            place_of_delivery: {
              location: { un_location_code: delivery, location_name: 'Destination Port' },
              service_type: 'CY',
            },
            legs: [
              {
                transport_call: {
                  vessel: { vessel_name: 'MSC GULSUN', vessel_imo_number: '9811000' },
                  carrier_service_code: 'IP1',
                  carrier_voyage_number: '2401W',
                  un_location_code: receipt,
                  facility_smdg_code: 'NSFT',
                  facility_name: 'Nhava Sheva Freight Terminal',
                  departure: { event_date_time: '2026-11-10T08:00:00Z', event_classifier_code: 'EST' },
                  arrival: { event_date_time: '2026-11-28T14:00:00Z', event_classifier_code: 'EST' },
                },
                cut_off_times: [
                  { cut_off_type: 'VGM', cut_off_date_time: '2026-11-08T18:00:00Z' },
                  { cut_off_type: 'DOCUMENTATION', cut_off_date_time: '2026-11-07T12:00:00Z' },
                ],
              },
            ],
          },
          {
            solution_id: 'MSC-SOL-002',
            total_transit_time_days: 23,
            number_of_legs: 2,
            place_of_receipt: {
              location: { un_location_code: receipt, location_name: 'Origin Terminal' },
              service_type: 'CY',
            },
            place_of_delivery: {
              location: { un_location_code: delivery, location_name: 'Destination Port' },
              service_type: 'CY',
            },
            legs: [
              {
                transport_call: {
                  vessel: { vessel_name: 'MSC OSCAR', vessel_imo_number: '9703291' },
                  carrier_service_code: 'LION',
                  carrier_voyage_number: '2402W',
                  un_location_code: receipt,
                  departure: { event_date_time: '2026-11-05T06:00:00Z', event_classifier_code: 'EST' },
                  arrival: { event_date_time: '2026-11-14T20:00:00Z', event_classifier_code: 'EST' },
                },
                cut_off_times: [
                  { cut_off_type: 'VGM', cut_off_date_time: '2026-11-03T18:00:00Z' },
                ],
              },
              {
                transport_call: {
                  vessel: { vessel_name: 'MSC MAYA', vessel_imo_number: '9708679' },
                  carrier_service_code: 'AE1',
                  carrier_voyage_number: '2403W',
                  un_location_code: 'SGSIN',
                  departure: { event_date_time: '2026-11-16T12:00:00Z', event_classifier_code: 'EST' },
                  arrival: { event_date_time: '2026-11-28T18:00:00Z', event_classifier_code: 'EST' },
                },
              },
            ],
          },
        ],
        total_solutions: 2,
        next_page_cursor: 'demo_next_cursor_token_123',
        has_more: true,
        queried_at: new Date().toISOString(),
      },
    };
  }

  if (cleanPath.startsWith('/api/v1/carriers/msc/commercial-schedules/vessels')) {
    return {
      success: true,
      message: 'MSC vessel schedules retrieved successfully',
      data: {
        carrier_code: 'MSC',
        carrier_scac: 'MSCU',
        vessel_schedules: [
          {
            vessel: { vessel_name: 'MSC GULSUN', vessel_imo_number: '9811000' },
            carrier_service_code: 'IP1',
            universal_service_reference: 'SR-IP1-2026',
            carrier_voyage_number: '2401W',
            universal_voyage_reference: 'VR-2401W-MSCU',
            port_calls: [
              {
                transport_call_sequence_number: 1,
                un_location_code: 'INNSA',
                facility_name: 'Nhava Sheva Freight Terminal',
                facility_smdg_code: 'NSFT',
                departure: { event_date_time: '2026-11-10T08:00:00Z', event_classifier_code: 'ACT' },
              },
              {
                transport_call_sequence_number: 2,
                un_location_code: 'EGSUZ',
                facility_name: 'Port Said East',
                arrival: { event_date_time: '2026-11-18T14:00:00Z', event_classifier_code: 'EST' },
                departure: { event_date_time: '2026-11-19T02:00:00Z', event_classifier_code: 'EST' },
              },
              {
                transport_call_sequence_number: 3,
                un_location_code: 'NLRTM',
                facility_name: 'ECT Delta Terminal',
                facility_smdg_code: 'ECT',
                arrival: { event_date_time: '2026-11-28T14:00:00Z', event_classifier_code: 'EST' },
              },
            ],
          },
        ],
        total_schedules: 1,
        next_page_cursor: '',
        has_more: false,
        queried_at: new Date().toISOString(),
      },
    };
  }

  if (cleanPath.startsWith('/api/v1/carriers/msc/commercial-schedules/ports')) {
    const urlObj = new URL('http://dummy' + path);
    const locode = urlObj.searchParams.get('unLocationCode') || 'NLRTM';
    return {
      success: true,
      message: 'MSC port schedules retrieved successfully',
      data: {
        carrier_code: 'MSC',
        carrier_scac: 'MSCU',
        un_location_code: locode,
        schedule_date: '2026-11-15',
        terminal_calls: [
          {
            terminal_code: 'ECT',
            terminal_name: 'ECT Delta Terminal',
            vessel: { vessel_name: 'MSC MAYA', vessel_imo_number: '9708679', is_dummy_vessel: false },
            carrier_service_code: 'LION',
            carrier_voyage_number: '2410W',
            event_type: 'ARRIVAL',
            event_classifier_code: 'EST',
            event_date_time: '2026-11-15T06:00:00Z',
            is_actual: false,
          },
          {
            terminal_code: 'APMT',
            terminal_name: 'APM Terminals Maasvlakte II',
            vessel: { vessel_name: 'MSC FLAMINIA', vessel_imo_number: '9225615', is_dummy_vessel: false },
            carrier_service_code: 'IP1',
            carrier_voyage_number: '2411E',
            event_type: 'DEPARTURE',
            event_classifier_code: 'ACT',
            event_date_time: '2026-11-15T18:30:00Z',
            is_actual: true,
          },
          {
            terminal_code: 'RWG',
            terminal_name: 'Rotterdam World Gateway',
            vessel: { vessel_name: 'FEEDER DUMMY 01', vessel_imo_number: '0000000', is_dummy_vessel: true },
            carrier_service_code: 'FEEDER',
            carrier_voyage_number: 'FD001',
            event_type: 'ARRIVAL',
            event_classifier_code: 'EST',
            event_date_time: '2026-11-15T21:00:00Z',
            is_actual: false,
          },
        ],
        total_events: 3,
        next_page_cursor: '',
        has_more: false,
        queried_at: new Date().toISOString(),
      },
    };
  }

  // MSC DCSA Just-in-Time (JIT) APIs
  if (cleanPath.startsWith('/api/v1/carriers/msc/jit/events') || cleanPath.startsWith('/api/carriers/msc/jit/events')) {
    return {
      success: true,
      message: 'JIT events retrieved successfully',
      data: {
        header: {
          apiVersion: '1.0',
          currentPage: 0,
          nextPage: 1,
          prevPage: null,
          lastPage: 2,
          firstPage: 0,
          eventsCount: 3,
        },
        berthEvents: [
          {
            eventId: 'evt-jit-001',
            eventCreatedDateTime: '2026-11-03T07:15:00Z',
            eventType: 'OPERATIONS',
            eventClassifierCode: 'ACT',
            eventDateTime: '2026-11-03T08:30:00+01:00',
            operationsEventTypeCode: 'ARRI',
            publisher: {
              publisherName: 'Antwerp Euroterminal N.V.',
              publisherRole: 'TERMINAL_OPERATOR',
            },
            publisherRole: 'TERMINAL_OPERATOR',
            eventLocation: {
              locationName: 'Antwerp PSA Noordzee Terminal',
              locationType: 'PORT',
              UNLocationCode: 'BEANR',
              facilitySMDGCode: 'PSA913',
              facilityTypeCode: 'BRTH',
              berthLocation: 'Quay 913',
            },
            portCallPhaseTypeCode: 'ALNG',
            facilityTypeCode: 'BRTH',
            delayReasonCode: '',
            remark: 'All fast alongside Quay 913 on schedule',
            transportCall: {
              transportCallID: 'tc-jit-991',
              transportCallReference: 'TCR-ANR-2026-11',
              portVisitReference: 'PVR-ANR-0081',
              carrierServiceCode: 'LION',
              carrierExportVoyageNumber: '2411W',
              carrierImportVoyageNumber: '2411E',
              transportCallSequenceNumber: 2,
              modeOfTransport: 'VESSEL',
              vessel: {
                vesselIMONumber: '9839272',
                vesselName: 'MSC ISABELLA',
                vesselFlag: 'PA',
                vesselCallSign: '3FDA2',
              },
            },
            vesselPosition: {
              latitude: '51.2721',
              longitude: '4.3218',
              timestamp: '2026-11-03T08:28:00Z',
            },
            milesToDestinationPort: 0,
            vesselDraft: 14.8,
            vesselDraftUnit: 'MTR',
            extensionsMsc: {
              ucId: 881203,
              routing: {
                previousPortCode: 'NLRTM',
                previousPortEtd: '2026-11-02T22:00:00Z',
                nextPortCode: 'FRLEH',
                nextPortEta: '2026-11-05T06:00:00Z',
              },
              move: {
                moveDischargeFull: 1420,
                moveDischargeEmpty: 120,
                moveLoadFull: 1850,
                moveLoadEmpty: 90,
                moveRestowFull: 12,
                moveRestowEmpty: 0,
              },
              terminal: {
                terminalName: 'Noordzee Terminal',
                mscTerminalCode: 'NZT913',
                berthLocation: 'Q913',
              },
              operatedBy: {
                vesselOperator: 'MSC Mediterranean Shipping Company S.A.',
              },
              pilotOnBoardTimeStamp: {
                piloteOnBoard: '2026-11-03T06:45:00+01:00',
              },
              service: {
                name: 'Silk / Lion Loop Service',
              },
              callStatus: {
                statusCode: 'CONFIRMED',
                description: 'Berth confirmed by Antwerp Port Authority',
              },
              vesselDraft: {
                draftOnArrivalForward: 14.2,
                draftOnArrivalAfter: 14.8,
                draftOnDepartureForward: 13.9,
                draftOnDepartureAfter: 14.5,
                airDraftAtArrivalInMeter: 48.2,
                airDraftAtDepartureInMeter: 49.0,
              },
              optionnalFields: {
                customsPortIdentifier: 'BE000001',
              },
              isFakeCall: false,
            },
          },
          {
            eventId: 'evt-jit-002',
            eventCreatedDateTime: '2026-11-03T06:00:00Z',
            eventType: 'OPERATIONS',
            eventClassifierCode: 'EST',
            eventDateTime: '2026-11-03T14:00:00+01:00',
            operationsEventTypeCode: 'STRT',
            publisher: {
              publisherName: 'Antwerp PSA Stevedoring',
              publisherRole: 'STEVEDORE',
            },
            publisherRole: 'STEVEDORE',
            eventLocation: {
              locationName: 'Antwerp PSA Noordzee Terminal',
              locationType: 'PORT',
              UNLocationCode: 'BEANR',
              facilitySMDGCode: 'PSA913',
              facilityTypeCode: 'BRTH',
            },
            portCallPhaseTypeCode: 'ALNG',
            facilityTypeCode: 'BRTH',
            delayReasonCode: 'CON',
            remark: 'Crane deployment delayed by 45 mins due to terminal congestion',
            transportCall: {
              transportCallID: 'tc-jit-991',
              transportCallReference: 'TCR-ANR-2026-11',
              carrierServiceCode: 'LION',
              carrierExportVoyageNumber: '2411W',
              vessel: {
                vesselIMONumber: '9839272',
                vesselName: 'MSC ISABELLA',
              },
            },
            extensionsMsc: {
              ucId: 881203,
              isFakeCall: false,
            },
          },
          {
            eventId: 'evt-jit-003',
            eventCreatedDateTime: '2026-11-02T18:00:00Z',
            eventType: 'OPERATIONS',
            eventClassifierCode: 'PLN',
            eventDateTime: '2026-11-04T18:00:00+01:00',
            operationsEventTypeCode: 'DEPA',
            publisherRole: 'CARRIER',
            eventLocation: {
              locationName: 'Antwerp Port',
              UNLocationCode: 'BEANR',
              facilityTypeCode: 'BRTH',
            },
            portCallPhaseTypeCode: 'OUBD',
            facilityTypeCode: 'BRTH',
            transportCall: {
              transportCallID: 'tc-jit-991',
              carrierServiceCode: 'LION',
              vessel: {
                vesselIMONumber: '9839272',
                vesselName: 'MSC ISABELLA',
              },
            },
            extensionsMsc: {
              ucId: 881203,
              isFakeCall: false,
            },
          },
        ],
      },
    };
  }

  if (cleanPath.includes('/jit/ports/') || cleanPath.includes('/jit/last/')) {
    const urlParts = cleanPath.split('/');
    const portCode = urlParts[urlParts.length - 1] === 'latest' ? urlParts[urlParts.length - 2] : urlParts[urlParts.length - 1];
    return {
      success: true,
      message: 'Latest JIT events retrieved successfully',
      data: {
        header: {
          apiVersion: '1.0',
          currentPage: 0,
          eventsCount: 1,
        },
        berthEvents: [
          {
            eventId: 'evt-latest-001',
            eventCreatedDateTime: '2026-11-03T09:00:00Z',
            eventType: 'OPERATIONS',
            eventClassifierCode: 'ACT',
            eventDateTime: '2026-11-03T08:30:00+01:00',
            operationsEventTypeCode: 'ARRI',
            publisherRole: 'PORT_AUTHORITY',
            eventLocation: {
              locationName: `${portCode.toUpperCase()} Marine Terminal`,
              UNLocationCode: portCode.toUpperCase(),
              facilityTypeCode: 'BRTH',
            },
            transportCall: {
              transportCallID: `tc-${portCode.toLowerCase()}-01`,
              carrierServiceCode: 'TA1',
              carrierExportVoyageNumber: '2412W',
              vessel: {
                vesselIMONumber: '9321483',
                vesselName: 'MSC GULSUN',
              },
            },
            extensionsMsc: {
              ucId: 774102,
              isFakeCall: false,
            },
          },
        ],
      },
    };
  }

  if (cleanPath.startsWith('/api/v1/carriers/msc/jit/timestamps') || cleanPath.startsWith('/api/carriers/msc/jit/timestamps')) {
    return {
      success: true,
      message: 'JIT timestamp submitted successfully',
      data: {
        status: 'SUBMITTED',
        status_code: 201,
        submission_id: 101,
        submitted_at: new Date().toISOString(),
      },
    };
  }

  if (cleanPath.startsWith('/api/v1/carriers/msc/jit/submissions') || cleanPath.startsWith('/api/carriers/msc/jit/submissions')) {
    if (cleanPath.includes('/submissions/')) {
      return {
        success: true,
        data: {
          id: 101,
          org_id: 1,
          user_id: 42,
          carrier_code: 'MSC',
          carrier_scac: 'MSCU',
          vessel_imo_number: '9839272',
          vessel_name: 'MSC ISABELLA',
          un_location_code: 'BEANR',
          facility_type_code: 'BRTH',
          operations_event_type_code: 'ARRI',
          event_classifier_code: 'ACT',
          event_date_time: '2026-11-03T10:00:00Z',
          carrier_voyage_number: '2411W',
          status: 'SUBMITTED',
          provider_status_code: 201,
          created_at: '2026-11-03T09:15:00Z',
        },
      };
    }
    return {
      success: true,
      data: {
        items: [
          {
            id: 101,
            org_id: 1,
            user_id: 42,
            carrier_code: 'MSC',
            carrier_scac: 'MSCU',
            vessel_imo_number: '9839272',
            vessel_name: 'MSC ISABELLA',
            un_location_code: 'BEANR',
            facility_type_code: 'BRTH',
            operations_event_type_code: 'ARRI',
            event_classifier_code: 'ACT',
            event_date_time: '2026-11-03T10:00:00Z',
            carrier_voyage_number: '2411W',
            status: 'SUBMITTED',
            provider_status_code: 201,
            created_at: '2026-11-03T09:15:00Z',
          },
          {
            id: 100,
            org_id: 1,
            user_id: 42,
            carrier_code: 'MSC',
            carrier_scac: 'MSCU',
            vessel_imo_number: '9321483',
            vessel_name: 'MSC GULSUN',
            un_location_code: 'NLRTM',
            facility_type_code: 'BRTH',
            operations_event_type_code: 'DEPA',
            event_classifier_code: 'EST',
            event_date_time: '2026-11-04T12:00:00Z',
            carrier_voyage_number: '2410E',
            status: 'SUBMITTED',
            provider_status_code: 201,
            created_at: '2026-11-02T14:30:00Z',
          },
        ],
        total: 2,
        limit: 20,
        offset: 0,
      },
    };
  }

  // ONE Contract Rate API (Task 5)
  if (cleanPath.includes('/contract-rates/search')) {
    let reqBody = {};
    try {
      reqBody = typeof opts.body === 'string' ? JSON.parse(opts.body) : (opts.body || {});
    } catch {}

    if (cleanPath.includes('/carriers/one/') || cleanPath.includes('/one/') || reqBody.porCode) {
      const por = reqBody.porCode || 'SGSIN';
      const del = reqBody.delCode || 'USLAX';
      const contractNum = reqBody.contractNumber || 'CON-ONE-2026-PAC';

      const mockOneRate = {
        contents: [
          [
            {
              contract: {
                contractNumber: contractNum,
                contractCustomerName: 'Acme Shipping Ltd',
                carrierName: 'Ocean Network Express',
                carrierCode: 'ONEY',
                amendment: 1,
                contractEffectiveDate: reqBody.effectiveDate || '2026-11-01',
                contractExpirationDate: reqBody.expirationDate || '2026-12-31',
                namedAccountCustomer: reqBody.namedAccountCustomer || 'Apex Retail',
              },
              route: {
                placeOfReceipt: por,
                delivery: del,
                receiveTerm: reqBody.receiveTerm || 'CY',
                deliveryTerm: reqBody.deliveryTerm || 'CY',
                transitTime: 14,
                routeNote: 'Transpacific Express direct',
              },
              rate: [
                {
                  ratingUnit: 'D2',
                  oceanFreight: 1850.0,
                  oftCurrency: 'USD',
                  freightTerm: 'P',
                  rateEffectiveDate: reqBody.effectiveDate || '2026-11-01',
                  rateExpirationDate: reqBody.expirationDate || '2026-12-31',
                  surcharges: [
                    { chargeCode: 'BAF', chargeName: 'Bunker Adjustment Factor', amount: 250.0, currency: 'USD', ratingUnit: 'BX', inclusiveFlag: 'Y', originDestinationFlag: 'F' },
                    { chargeCode: 'THC', chargeName: 'Terminal Handling Origin', amount: 140.0, currency: 'SGD', ratingUnit: 'BX', inclusiveFlag: 'N', originDestinationFlag: 'O' },
                    { chargeCode: 'DOC', chargeName: 'Documentation Fee', amount: 50.0, currency: 'USD', ratingUnit: 'BL', inclusiveFlag: 'N', originDestinationFlag: 'F' },
                  ],
                  arbitraries: [
                    { arbitraryType: 'ORIGIN', locationCode: por, transportMode: 'TRUCK', amount: 80.0, currency: 'SGD' },
                  ],
                },
                {
                  ratingUnit: 'D4',
                  oceanFreight: 2400.0,
                  oftCurrency: 'USD',
                  freightTerm: 'P',
                  rateEffectiveDate: reqBody.effectiveDate || '2026-11-01',
                  rateExpirationDate: reqBody.expirationDate || '2026-12-31',
                  surcharges: [
                    { chargeCode: 'BAF', chargeName: 'Bunker Adjustment Factor', amount: 350.0, currency: 'USD', ratingUnit: 'BX', inclusiveFlag: 'Y', originDestinationFlag: 'F' },
                    { chargeCode: 'THC', chargeName: 'Terminal Handling Origin', amount: 200.0, currency: 'SGD', ratingUnit: 'BX', inclusiveFlag: 'N', originDestinationFlag: 'O' },
                  ],
                },
                {
                  ratingUnit: 'D5',
                  oceanFreight: 2550.0,
                  oftCurrency: 'USD',
                  freightTerm: 'P',
                  rateEffectiveDate: reqBody.effectiveDate || '2026-11-01',
                  rateExpirationDate: reqBody.expirationDate || '2026-12-31',
                  surcharges: [],
                },
              ],
              demurrageDetention: [
                { bound: 'Origin', freeTimeDays: 7, source: 'Contract', calculationType: 'Calendar Days', commodityName: 'General Cargo' },
                { bound: 'Destination', freeTimeDays: 10, source: 'Tariff', calculationType: 'Calendar Days', commodityName: 'General Cargo' },
              ],
            },
          ],
        ],
      };

      return {
        success: true,
        message: 'ONE contract rates retrieved successfully',
        data: {
          result: mockOneRate,
          savedRecords: [
            {
              rate: {
                id: 88,
                contract_number: contractNum,
                place_of_receipt: por,
                place_of_delivery: del,
              },
            },
          ],
        },
      };
    }

    const offerRef = reqBody.offer_reference || 'FYKWYM47X.00004';
    const holderCode = reqBody.rate_holder_code || 'MSC12345';
    const reason = reqBody.reason || 'RateInquiry';

    const mockOffer = {
      Reference: offerRef,
      Version: 2,
      ExternalReference: 'Mock Data-Contract Rate Integration',
      RateCardType: 'SVC',
      TariffTier: null,
      ShipmentTerms: 'CY/CY',
      OriginShipmentMethod: 'FCL',
      DestinationShipmentMethod: 'FCL',
      OriginModeOfTransport: 'VESSEL',
      DestinationModeOfTransport: 'VESSEL',
      QuoteExpirationDate: '2026-12-31T23:59:59Z',
      ValidFrom: '2026-01-01T00:00:00Z',
      ValidTo: '2026-12-31T23:59:59Z',
      FrtAmount: 1850.0,
      FrtAmountWithInvoicedAllIn: 1850.0,
      TotalAmountPerBillOfLading: 70.0,
      TotalAmountPerEquipment: 1850.0,
      FrtCurrency: 'USD',
      RateHolders: [
        { MscCode: holderCode, Code: holderCode, Name: 'Apex Global Logistics Corp' },
      ],
      NacCodes: [
        {
          RateHolders: [{ MscCode: holderCode, Name: 'Apex Global Logistics Corp' }],
          Baskets: [{ NacCode: 'NAC-EUR-ASIA-01', NamedAccounts: [{ MscCode: holderCode, Name: 'Apex Global Logistics Corp' }] }],
        },
      ],
      PortsOfLoading: [{ UnCode: 'GBFXT' }],
      PortsOfDischarge: [{ UnCode: 'MYPKG' }],
      Origins: [{ UnCode: 'GBFXT', LocationName: 'Felixstowe' }],
      Destinations: [{ UnCode: 'MYPKG', LocationName: 'Port Klang' }],
      OriginDryPorts: [],
      DestinationDryports: [],
      ContainerSpecifications: [
        { ContainerSizeTypeId: 1, IsNonOperatingReefer: false, SizeAndType: '40DV' },
        { ContainerSizeTypeId: 2, IsNonOperatingReefer: false, SizeAndType: '40HC' },
      ],
      ContainerIsEmpty: false,
      ContainerIsShipperOwned: false,
      CargoIsDangerous: false,
      CommodityHarmonizedSystemCodes: [{ NomenclatureCode: '847130' }],
      DangerousCargoSubstances: [],
      DangerousCargoClass: [],
      AccessorialCharges: [
        {
          Code: 'CSF',
          LongDisplayName: 'Carrier Security Fee',
          Group: 'SECURITY',
          Applicability: 'AtOrigin',
          ApplicabilityToFreightAmount: 'SubjectTo',
          IsInvoicedAsAllIn: false,
          IsLocal: false,
          IsPaidWithFreight: true,
          IsWaived: false,
          IsVatos: false,
          VisibleOnManifest: true,
          HasRemainingConditions: false,
          Rates: [
            {
              Amount: 13.0,
              CalculationMethod: {
                Amount: 13.0,
                CalculationMethodDescription: 'Per Container Fixed Fee',
                ChargeLevel: 'Equipment',
                Currency: 'GBP',
                Type: 'FixedAmount',
              },
              ValidFrom: '2026-01-01',
              ValidTo: '2026-12-31',
            },
          ],
        },
        {
          Code: 'DRT',
          LongDisplayName: 'Destination Terminal Handling Charge',
          Group: 'TERMINAL',
          Applicability: 'AtDestination',
          ApplicabilityToFreightAmount: 'SubjectTo',
          IsInvoicedAsAllIn: false,
          IsLocal: true,
          IsPaidWithFreight: false,
          IsWaived: false,
          IsVatos: false,
          VisibleOnManifest: true,
          HasRemainingConditions: true,
          RemainingConditions: {
            WeightUnit: 'KGM',
            MinWeight: 0,
            MaxWeight: 30000,
            ElectronicBillOfLading: true,
          },
          Rates: [
            {
              Amount: 165.0,
              CalculationMethod: {
                Amount: 165.0,
                CalculationMethodDescription: 'Per Container Terminal Handling',
                ChargeLevel: 'Equipment',
                Currency: 'USD',
                Type: 'FixedAmount',
              },
              ValidFrom: '2026-01-01',
              ValidTo: '2026-06-30',
            },
            {
              Amount: 175.0,
              CalculationMethod: {
                Amount: 175.0,
                CalculationMethodDescription: 'Per Container Terminal Handling (H2 Tier)',
                ChargeLevel: 'Equipment',
                Currency: 'USD',
                Type: 'FixedAmount',
              },
              ValidFrom: '2026-07-01',
              ValidTo: '2026-12-31',
            },
          ],
        },
        {
          Code: 'DOC',
          LongDisplayName: 'Documentation Fee',
          Group: 'DOCUMENTATION',
          Applicability: 'AsFreight',
          ApplicabilityToFreightAmount: 'SubjectTo',
          IsInvoicedAsAllIn: false,
          IsLocal: false,
          IsPaidWithFreight: true,
          IsWaived: false,
          IsVatos: false,
          VisibleOnManifest: false,
          HasRemainingConditions: false,
          Rates: [
            {
              Amount: 55.0,
              CalculationMethod: {
                Amount: 55.0,
                CalculationMethodDescription: 'Per Bill of Lading',
                ChargeLevel: 'BillOfLading',
                Currency: 'GBP',
                Type: 'FixedAmount',
              },
              ValidFrom: '2026-01-01',
              ValidTo: '2026-12-31',
            },
          ],
        },
        {
          Code: 'BRC',
          LongDisplayName: 'Bunker Recovery Charge',
          Group: 'BUNKER',
          Applicability: 'AsFreight',
          ApplicabilityToFreightAmount: 'InclusiveOf',
          IsInvoicedAsAllIn: true,
          IsLocal: false,
          IsPaidWithFreight: true,
          IsWaived: false,
          IsVatos: true,
          VisibleOnManifest: true,
          HasRemainingConditions: false,
          Rates: [
            {
              Amount: 220.0,
              CalculationMethod: {
                Amount: 220.0,
                CalculationMethodDescription: 'Quarterly Bunker Adjustment Factor',
                ChargeLevel: 'Equipment',
                Currency: 'USD',
                Type: 'FixedAmount',
              },
              ValidFrom: '2026-01-01',
              ValidTo: '2026-12-31',
            },
          ],
        },
      ],
    };

    return {
      success: true,
      message: 'Contract rates retrieved successfully',
      data: {
        result: {
          is_array: false,
          offers_count: 1,
          offer: mockOffer,
          offers: [mockOffer],
          retrieved_at: new Date().toISOString(),
        },
        savedRecord: {
          id: 1,
          org_id: 1,
          carrier_code: 'msc',
          carrier_scac: 'MSCU',
          offer_reference: offerRef,
          version: 2,
          rate_holder_code: holderCode,
          reason: reason,
          origin_port: 'GBFXT',
          destination_port: 'MYPKG',
          origin_name: 'Felixstowe',
          destination_name: 'Port Klang',
          equipment_type: '40DV',
          freight_amount: 1850.0,
          freight_currency: 'USD',
          valid_from: '2026-01-01T00:00:00Z',
          valid_to: '2026-12-31T23:59:59Z',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      },
    };
  }

  if (cleanPath.includes('/contract-rates/offers/') && cleanPath.endsWith('/versions')) {
    const parts = cleanPath.split('/offers/')[1].split('/versions')[0];
    const offerRef = decodeURIComponent(parts);
    return {
      success: true,
      data: [
        {
          id: 102,
          org_id: 1,
          offer_reference: offerRef,
          version: 2,
          rate_holder_code: 'MSC12345',
          reason: 'RateInquiry',
          freight_amount: 1850.0,
          freight_currency: 'USD',
          valid_from: '2026-01-01T00:00:00Z',
          valid_to: '2026-12-31T23:59:59Z',
          created_at: '2026-11-03T14:00:00Z',
        },
        {
          id: 101,
          org_id: 1,
          offer_reference: offerRef,
          version: 1,
          rate_holder_code: 'MSC12345',
          reason: 'RateInquiry',
          freight_amount: 1750.0,
          freight_currency: 'USD',
          valid_from: '2025-06-01T00:00:00Z',
          valid_to: '2025-12-31T23:59:59Z',
          created_at: '2025-06-01T10:00:00Z',
        },
      ],
    };
  }

  if (cleanPath.startsWith('/api/v1/carriers/msc/contract-rates/') || cleanPath.startsWith('/api/carriers/msc/contract-rates/')) {
    const parts = cleanPath.split('/');
    const lastPart = parts[parts.length - 1];
    if (lastPart && !isNaN(Number(lastPart))) {
      const offerId = Number(lastPart);
      return {
        success: true,
        data: {
          offer: {
            id: offerId,
            org_id: 1,
            carrier_code: 'msc',
            carrier_scac: 'MSCU',
            offer_reference: 'FYKWYM47X.00004',
            version: 2,
            rate_holder_code: 'MSC12345',
            reason: 'RateInquiry',
            origin_port: 'GBFXT',
            destination_port: 'MYPKG',
            origin_name: 'Felixstowe',
            destination_name: 'Port Klang',
            equipment_type: '40DV',
            freight_amount: 1850.0,
            freight_currency: 'USD',
            valid_from: '2026-01-01T00:00:00Z',
            valid_to: '2026-12-31T23:59:59Z',
            created_at: '2026-11-03T14:00:00Z',
            updated_at: '2026-11-03T14:00:00Z',
          },
          charges: [
            {
              id: 501,
              contract_rate_id: offerId,
              charge_code: 'CSF',
              charge_name: 'Carrier Security Fee',
              amount: 13.0,
              currency: 'GBP',
              charge_level: 'Equipment',
              calculation_type: 'FixedAmount',
              is_prepaid: true,
              included_in_freight: false,
            },
            {
              id: 502,
              contract_rate_id: offerId,
              charge_code: 'DRT',
              charge_name: 'Destination Terminal Handling Charge',
              amount: 165.0,
              currency: 'USD',
              charge_level: 'Equipment',
              calculation_type: 'FixedAmount',
              is_prepaid: false,
              included_in_freight: false,
            },
            {
              id: 503,
              contract_rate_id: offerId,
              charge_code: 'DOC',
              charge_name: 'Documentation Fee',
              amount: 55.0,
              currency: 'GBP',
              charge_level: 'BillOfLading',
              calculation_type: 'FixedAmount',
              is_prepaid: true,
              included_in_freight: false,
            },
            {
              id: 504,
              contract_rate_id: offerId,
              charge_code: 'BRC',
              charge_name: 'Bunker Recovery Charge',
              amount: 220.0,
              currency: 'USD',
              charge_level: 'Equipment',
              calculation_type: 'FixedAmount',
              is_prepaid: true,
              included_in_freight: true,
            },
          ],
        },
      };
    }
  }

  if (cleanPath === '/api/v1/carriers/msc/contract-rates' || cleanPath === '/api/carriers/msc/contract-rates') {
    return {
      success: true,
      data: {
        items: [
          {
            id: 1,
            org_id: 1,
            carrier_code: 'msc',
            carrier_scac: 'MSCU',
            offer_reference: 'FYKWYM47X.00004',
            version: 2,
            rate_holder_code: 'MSC12345',
            reason: 'RateInquiry',
            origin_port: 'GBFXT',
            destination_port: 'MYPKG',
            origin_name: 'Felixstowe',
            destination_name: 'Port Klang',
            equipment_type: '40DV',
            freight_amount: 1850.0,
            freight_currency: 'USD',
            valid_from: '2026-01-01T00:00:00Z',
            valid_to: '2026-12-31T23:59:59Z',
            created_at: '2026-11-03T14:00:00Z',
          },
          {
            id: 2,
            org_id: 1,
            carrier_code: 'msc',
            carrier_scac: 'MSCU',
            offer_reference: 'MSC241103001',
            version: 1,
            rate_holder_code: 'MSCGBL',
            reason: 'BOOKING',
            origin_port: 'BEANR',
            destination_port: 'USNYC',
            origin_name: 'Antwerp',
            destination_name: 'New York',
            equipment_type: '40HC',
            freight_amount: 2250.0,
            freight_currency: 'USD',
            valid_from: '2026-11-01T00:00:00Z',
            valid_to: '2026-12-31T23:59:59Z',
            created_at: '2026-11-03T12:30:00Z',
          },
        ],
        total: 2,
        limit: 20,
        offset: 0,
      },
    };
  }

  // ONE Saved Contract Rates (Task 5)
  if (cleanPath === '/api/v1/carriers/one/contract-rates' || cleanPath === '/api/carriers/one/contract-rates') {
    return {
      success: true,
      data: {
        items: [
          {
            rate: {
              id: 101,
              org_id: 1,
              carrier_code: 'one',
              carrier_scac: 'ONEY',
              contract_number: 'CON-ONE-2026-PAC',
              customer_name: 'Acme Shipping Ltd',
              amendment: 1,
              place_of_receipt: 'SGSIN',
              place_of_delivery: 'USLAX',
              receive_term: 'CY',
              delivery_term: 'CY',
              cargo_type: 'GC',
              transit_time: 14,
              effective_date: '2026-11-01',
              expiration_date: '2026-12-31',
              created_at: '2026-11-06T12:00:00Z',
            },
            details: [
              {
                detail: {
                  id: 201,
                  container_size: 'D2',
                  ocean_freight: 1850.0,
                  currency: 'USD',
                  freight_term: 'P',
                  effective_date: '2026-11-01',
                  expiration_date: '2026-12-31',
                },
                charges: [
                  { charge_code: 'BAF', charge_name: 'Bunker Adjustment Factor', amount: 250.0, currency: 'USD', rating_unit: 'BX', inclusive_flag: 'Y', origin_destination_flag: 'F' },
                  { charge_code: 'THC', charge_name: 'Terminal Handling Origin', amount: 140.0, currency: 'SGD', rating_unit: 'BX', inclusive_flag: 'N', origin_destination_flag: 'O' },
                ],
              },
              {
                detail: {
                  id: 202,
                  container_size: 'D4',
                  ocean_freight: 2400.0,
                  currency: 'USD',
                  freight_term: 'P',
                  effective_date: '2026-11-01',
                  expiration_date: '2026-12-31',
                },
                charges: [],
              },
            ],
          },
        ],
        total: 1,
        limit: 15,
        offset: 0,
      },
    };
  }

  // ── MSC Referential Master Data APIs (Task 4) ─────────────────────────────
  if (cleanPath.includes('/referential/equipment-activities/sync')) {
    return {
      success: true,
      data: {
        carrierCode: 'MSC',
        datasetType: 'EQUIPMENT_ACTIVITIES',
        status: 'SUCCESS',
        recordCount: 22,
        syncedAt: new Date().toISOString(),
        message: 'Equipment activities synchronized successfully',
      },
    };
  }

  if (cleanPath.includes('/referential/equipment-activities')) {
    const sampleActivities = [
      {
        id: 1,
        carrier_code: 'MSC',
        activity_code: 'LOAD',
        description: 'Loaded on ocean vessel for international transit',
        glossary: 'Physical placement and lashing of container on vessel cellular bay',
        event_type: 'EQUIPMENT',
        event_classifier: 'ACT',
        transport_mode: 'VESSEL',
        facility_type: 'POTE',
        equipment_status: 'LADEN',
        shipment_status: 'IN_TRANSIT',
        edi_mappings: [
          { carrierEquipmentActivityCode: 'AL', equipmentStatusCode: 'L', shipmentStatusCode: 'AE' },
          { carrierEquipmentActivityCode: 'LOAD', equipmentStatusCode: 'LADEN', shipmentStatusCode: 'OA' },
        ],
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
      {
        id: 2,
        carrier_code: 'MSC',
        activity_code: 'DISC',
        description: 'Discharged from ocean vessel to marine container terminal',
        glossary: 'Unloading of container from vessel gantry crane to terminal quay',
        event_type: 'EQUIPMENT',
        event_classifier: 'ACT',
        transport_mode: 'VESSEL',
        facility_type: 'POTE',
        equipment_status: 'LADEN',
        shipment_status: 'ARRIVED',
        edi_mappings: [
          { carrierEquipmentActivityCode: 'UV', equipmentStatusCode: 'L', shipmentStatusCode: 'UV' },
        ],
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
      {
        id: 3,
        carrier_code: 'MSC',
        activity_code: 'GATE_IN',
        description: 'Container gated in at origin depot / terminal gate',
        glossary: 'Receipt of laden or empty equipment through terminal gate inspection',
        event_type: 'EQUIPMENT',
        event_classifier: 'ACT',
        transport_mode: 'TRUCK',
        facility_type: 'DEPO',
        equipment_status: 'LADEN',
        shipment_status: 'RECEIVED',
        edi_mappings: [
          { carrierEquipmentActivityCode: 'TI', equipmentStatusCode: 'L', shipmentStatusCode: 'TI' },
        ],
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
      {
        id: 4,
        carrier_code: 'MSC',
        activity_code: 'STOW',
        description: 'Container stowed on board vessel per bay plan',
        glossary: 'Final cellular bay positioning confirmed by vessel chief mate',
        event_type: 'EQUIPMENT',
        event_classifier: 'PLN',
        transport_mode: 'VESSEL',
        facility_type: 'POTE',
        equipment_status: 'LADEN',
        shipment_status: 'STOWED',
        edi_mappings: [
          { carrierEquipmentActivityCode: 'STW', equipmentStatusCode: 'L', shipmentStatusCode: 'ST' },
        ],
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
    ];
    return {
      success: true,
      data: {
        items: sampleActivities,
        total: sampleActivities.length,
        limit: 50,
        offset: 0,
      },
    };
  }

  if (cleanPath.includes('/referential/vessels/') && !cleanPath.endsWith('/vessels')) {
    const vesselId = decodeURIComponent(cleanPath.split('/referential/vessels/')[1].split('?')[0]);
    return {
      success: true,
      data: {
        id: 101,
        carrier_code: 'MSC',
        vessel_imo_number: vesselId.match(/^\d+$/) ? vesselId : '9839438',
        vessel_name: vesselId.match(/^\d+$/) ? 'MSC ARINA' : vesselId.toUpperCase(),
        vessel_flag: 'PA',
        vessel_call_sign: '3FGH2',
        status: 'ACTIVE',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
    };
  }

  if (cleanPath.includes('/referential/vessels')) {
    const sampleVessels = [
      {
        id: 101,
        carrier_code: 'MSC',
        vessel_imo_number: '9839438',
        vessel_name: 'MSC ARINA',
        vessel_flag: 'PA',
        vessel_call_sign: '3FGH2',
        status: 'ACTIVE',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
      {
        id: 102,
        carrier_code: 'MSC',
        vessel_imo_number: '9839440',
        vessel_name: 'MSC ISABELLA',
        vessel_flag: 'LR',
        vessel_call_sign: 'D5TL8',
        status: 'ACTIVE',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
      {
        id: 103,
        carrier_code: 'MSC',
        vessel_imo_number: '9857157',
        vessel_name: 'MSC GULSUN',
        vessel_flag: 'PA',
        vessel_call_sign: '3FRO4',
        status: 'ACTIVE',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
    ];
    return {
      success: true,
      data: {
        items: sampleVessels,
        total: sampleVessels.length,
        limit: 50,
        offset: 0,
      },
    };
  }

  if (cleanPath.includes('/referential/unlocationcodes/') && !cleanPath.endsWith('/unlocationcodes')) {
    const unLocode = decodeURIComponent(cleanPath.split('/referential/unlocationcodes/')[1].split('?')[0]);
    return {
      success: true,
      data: {
        id: 501,
        carrier_code: 'MSC',
        un_location_code: unLocode.toUpperCase(),
        country_code: unLocode.substring(0, 2).toUpperCase(),
        location_code: unLocode.substring(2).toUpperCase(),
        location_name: unLocode.toUpperCase() === 'USNYC' ? 'New York' : 'Port of ' + unLocode.toUpperCase(),
        status: 'AI',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
    };
  }

  if (cleanPath.includes('/referential/unlocationcodes')) {
    const sampleLocations = [
      {
        id: 501,
        carrier_code: 'MSC',
        un_location_code: 'USNYC',
        country_code: 'US',
        location_code: 'NYC',
        location_name: 'New York',
        status: 'AI',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
      {
        id: 502,
        carrier_code: 'MSC',
        un_location_code: 'NLRTM',
        country_code: 'NL',
        location_code: 'RTM',
        location_name: 'Rotterdam',
        status: 'AI',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
      {
        id: 503,
        carrier_code: 'MSC',
        un_location_code: 'SGSIN',
        country_code: 'SG',
        location_code: 'SIN',
        location_name: 'Singapore',
        status: 'AI',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
      {
        id: 504,
        carrier_code: 'MSC',
        un_location_code: 'GBFXT',
        country_code: 'GB',
        location_code: 'FXT',
        location_name: 'Felixstowe',
        status: 'AI',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
    ];
    return {
      success: true,
      data: {
        items: sampleLocations,
        total: sampleLocations.length,
        limit: 50,
        offset: 0,
      },
    };
  }

  if (cleanPath.includes('/referential/hs-codes/') && !cleanPath.endsWith('/hs-codes')) {
    const hsCode = decodeURIComponent(cleanPath.split('/referential/hs-codes/')[1].split('?')[0]);
    return {
      success: true,
      data: {
        id: 701,
        carrier_code: 'MSC',
        hs_code: hsCode,
        code_description: hsCode === '090121' ? 'Coffee, roasted: Not decaffeinated' : 'Harmonized commodity tariff code ' + hsCode,
        status: 'ACTIVE',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
    };
  }

  if (cleanPath.includes('/referential/hs-codes')) {
    const sampleHSCodes = [
      {
        id: 701,
        carrier_code: 'MSC',
        hs_code: '090121',
        code_description: 'Coffee, roasted: Not decaffeinated',
        status: 'ACTIVE',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
      {
        id: 702,
        carrier_code: 'MSC',
        hs_code: '850440',
        code_description: 'Static converters (e.g. rectifiers, solar inverters)',
        status: 'ACTIVE',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
      {
        id: 703,
        carrier_code: 'MSC',
        hs_code: '870323',
        code_description: 'Motor cars and vehicles, spark-ignition engine of cylinder capacity > 1500cc but <= 3000cc',
        status: 'ACTIVE',
        created_at: '2026-11-04T08:00:00Z',
        updated_at: '2026-11-04T08:00:00Z',
      },
    ];
    return {
      success: true,
      data: {
        items: sampleHSCodes,
        total: sampleHSCodes.length,
        limit: 50,
        offset: 0,
      },
    };
  }

  if (cleanPath.includes('/referential/sync-status')) {
    return {
      success: true,
      data: {
        carrier: 'MSC',
        sync: [
          {
            id: 1,
            carrier_code: 'MSC',
            dataset_type: 'EQUIPMENT_ACTIVITIES',
            status: 'SUCCESS',
            record_count: 22,
            last_synced_at: '2026-11-04T08:00:00Z',
            last_error: null,
          },
          {
            id: 2,
            carrier_code: 'MSC',
            dataset_type: 'VESSELS',
            status: 'SUCCESS',
            record_count: 145,
            last_synced_at: '2026-11-04T07:30:00Z',
            last_error: null,
          },
          {
            id: 3,
            carrier_code: 'MSC',
            dataset_type: 'UNLOCATION_CODES',
            status: 'SUCCESS',
            record_count: 320,
            last_synced_at: '2026-11-04T07:15:00Z',
            last_error: null,
          },
          {
            id: 4,
            carrier_code: 'MSC',
            dataset_type: 'HARMONIZED_SYSTEM_CODES',
            status: 'SUCCESS',
            record_count: 512,
            last_synced_at: '2026-11-04T07:00:00Z',
            last_error: null,
          },
        ],
      },
    };
  }

  // Email workspace: find a lead, customer or RFQ to link a conversation to.
  if (cleanPath === '/api/v1/communications/crm/search') {
    const q = new URLSearchParams(path.split('?')[1] || '');
    const type = (q.get('type') || 'LEAD').toUpperCase();
    const term = (q.get('q') || '').toLowerCase();
    const limit = Number(q.get('limit')) || 10;
    const rows = type === 'CUSTOMER'
      ? customersStore.map((c) => ({ entity_type: 'CUSTOMER', entity_id: c.id, name: c.name, subtitle: c.customer_code || c.domain || '' }))
      : type === 'RFQ'
        ? rfqsStore.map((r) => ({ entity_type: 'RFQ', entity_id: r.id, name: r.rfq_number || `RFQ #${r.id}`, subtitle: [r.customer_name, [r.origin_code || r.origin, r.destination_code || r.destination].filter(Boolean).join(' → ')].filter(Boolean).join(' · ') }))
        : leadsStore.map((l) => ({ entity_type: 'LEAD', entity_id: l.id, name: l.company_name, subtitle: [l.contact_name, l.email].filter(Boolean).join(' · ') }));
    const hits = term ? rows.filter((r) => `${r.name} ${r.subtitle} ${r.entity_id}`.toLowerCase().includes(term)) : rows;
    return { success: true, data: hits.slice(0, limit) };
  }

  // Fallback for any other API route
  return {
    success: true,
    data: [],
  };
}
