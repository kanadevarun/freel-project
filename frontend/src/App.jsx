import React, { useState, Suspense } from 'react';
import lazyWithRetry from './utils/lazyWithRetry';
import RouteFallback from './components/RouteFallback';
import { OCEAN_CARRIERS_ENABLED, ADJUSTMENT_NOTES_ENABLED, DOCUMENTS_LIBRARY_ENABLED } from './config/features';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import SplashScreen from './components/Splash/SplashScreen';
import PublicLayout from './layouts/PublicLayout/PublicLayout';
import Landing from './pages/public/Landing/Landing';
const ProductHub = lazyWithRetry(() => import('./pages/public/product/ProductHub'));
const ProductPage = lazyWithRetry(() => import('./pages/public/product/ProductPage'));
import { CARRIER_CONNECTIONS, MODULES, TEAMS, TOOL_PAGES } from './pages/public/product/modules';
const AirFreight = lazyWithRetry(() => import('./pages/public/Services/AirFreight'));
const SeaFreight = lazyWithRetry(() => import('./pages/public/Services/SeaFreight'));
const RoadTransport = lazyWithRetry(() => import('./pages/public/Services/RoadTransport'));
const CustomsBrokerage = lazyWithRetry(() => import('./pages/public/Services/CustomsBrokerage'));
const RFQLanding = lazyWithRetry(() => import('./pages/public/Solutions/RFQLanding'));
const ShipmentTracking = lazyWithRetry(() => import('./pages/public/Solutions/ShipmentTracking'));

// Trade Intelligence - Guides
const IncotermsPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/guides/incoterms/Page'));
const AirFreightPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/guides/air-freight/Page'));
const ImportExportBasicsPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/guides/import-export-basics/Page'));
const DocumentationGuidePage = lazyWithRetry(() => import('./pages/public/trade-intelligence/guides/documentation-guide/Page'));
const SeaFreightGuidePage = lazyWithRetry(() => import('./pages/public/trade-intelligence/guides/sea-freight/Page'));
const CustomsClearanceGuidePage = lazyWithRetry(() => import('./pages/public/trade-intelligence/guides/customs-clearance/Page'));
// Other Trade Intelligence routes map directly to ComingSoonPage with props.

// Trade Intelligence - Coming Soon
const ComingSoonPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/coming-soon/ComingSoonPage'));
const TradeIntelligenceHubPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/hub/Page'));
import PageMeta from './seo/PageMeta.jsx';
const CbmCalculatorPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/calculators/cbm-calculator/Page'));
const VolumetricWeightPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/calculators/volumetric-weight/Page'));
const ContainerLoadPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/calculators/container-load/Page'));
const FreightCostPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/calculators/freight-cost/Page'));
const TransitTimePage = lazyWithRetry(() => import('./pages/public/trade-intelligence/calculators/transit-time/Page'));
const DutyCalculatorPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/calculators/duty-calculator/Page'));
const ContainerSizesPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/references/container-sizes/Page'));
const PortDirectoryPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/references/port-directory/Page'));
const AirportDirectoryPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/references/airport-directory/Page'));
const DangerousGoodsPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/references/dangerous-goods/Page'));
const HsnCodesPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/references/hsn-codes/Page'));
const TradeProfilesPage = lazyWithRetry(() => import('./pages/public/trade-intelligence/references/country-trade-profiles/Page'));

const BlogPage = lazyWithRetry(() => import('./pages/public/Blog/BlogPage'));
const About = lazyWithRetry(() => import('./pages/public/About/About'));
const Contact = lazyWithRetry(() => import('./pages/public/Contact/Contact'));
const RequestDemoPage = lazyWithRetry(() => import('./pages/public/Demo/RequestDemoPage'));
import ScrollToTop from './components/ScrollToTop';
import { Link } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RBACProvider } from './context/RBACContext';
import AuthLayout from './layouts/AuthLayout/AuthLayout';
const VerifyEmailPage = lazyWithRetry(() => import('./pages/auth/VerifyEmail/VerifyEmailPage'));
const LoginPage = lazyWithRetry(() => import('./pages/auth/Login/LoginPage'));
const ForgotPasswordPage = lazyWithRetry(() => import('./pages/auth/ForgotPassword/ForgotPasswordPage'));
const ResetPasswordPage = lazyWithRetry(() => import('./pages/auth/ResetPassword/ResetPasswordPage'));
const CallbackPage = lazyWithRetry(() => import('./pages/auth/Callback/CallbackPage'));
const AcceptInvitePage = lazyWithRetry(() => import('./pages/auth/AcceptInvite/AcceptInvitePage'));
import PublicOnlyRoute from './routes/PublicOnlyRoute';
import ProtectedRoute from './routes/ProtectedRoute';
import RequirePermission from './routes/RequirePermission';
import SettingsIndex from './routes/SettingsIndex';
import AppShell from './layouts/AppShell/AppShell';
const DashboardHome = lazyWithRetry(() => import('./pages/dashboard/Home/DashboardHome'));
const ReportsPage = lazyWithRetry(() => import('./pages/dashboard/Reports/ReportsPage'));
const UsersPage = lazyWithRetry(() => import('./pages/dashboard/Settings/UsersPage'));
const CompanyProfilePage = lazyWithRetry(() => import('./pages/dashboard/Settings/CompanyProfilePage'));
const WorkspaceSettingsPage = lazyWithRetry(() => import('./pages/dashboard/Settings/WorkspaceSettingsPage'));
const EmailSettingsPage = lazyWithRetry(() => import('./pages/dashboard/Settings/EmailSettingsPage'));
const RolesPage = lazyWithRetry(() => import('./pages/dashboard/Settings/RolesPage'));
const CarrierIntegrationsPage = lazyWithRetry(() => import('./pages/dashboard/Settings/CarrierIntegrationsPage'));
const AuditLogsPage = lazyWithRetry(() => import('./pages/dashboard/Settings/AuditLogsPage'));
const LeadsPage = lazyWithRetry(() => import('./pages/dashboard/Leads/LeadsPage'));
const RFQPage = lazyWithRetry(() => import('./pages/dashboard/RFQ/RFQPage'));
const RFQDetailPage = lazyWithRetry(() => import('./pages/dashboard/RFQ/RFQDetailPage'));
const BookingsPage = lazyWithRetry(() => import('./pages/dashboard/Bookings/BookingsPage'));
const BookingDetailPage = lazyWithRetry(() => import('./pages/dashboard/Bookings/BookingDetailPage'));
const ShipmentsPage = lazyWithRetry(() => import('./pages/dashboard/Shipments/ShipmentsPage'));
const ShipmentDetail = lazyWithRetry(() => import('./pages/dashboard/Shipments/ShipmentDetail'));
const ContractsPage = lazyWithRetry(() => import('./pages/dashboard/Contracts/ContractsPage'));
const ContractDocumentsPage = lazyWithRetry(() => import('./pages/dashboard/Contracts/ContractDocumentsPage'));
const RateManagementPage = lazyWithRetry(() => import('./pages/dashboard/RateManagement/RateManagementPage'));
const QuotationsPage = lazyWithRetry(() => import('./pages/dashboard/Quotations/QuotationsPage'));
const TrackingPage = lazyWithRetry(() => import('./pages/dashboard/Tracking/TrackingPage'));
const TrackingDetailPage = lazyWithRetry(() => import('./pages/dashboard/Tracking/TrackingDetailPage'));
const ApprovalsPage = lazyWithRetry(() => import('./pages/dashboard/Approvals/ApprovalsPage'));
const RecommendationCenterPage = lazyWithRetry(() => import('./pages/dashboard/Recommendations/RecommendationCenterPage'));
const WorkflowAutomationsPage = lazyWithRetry(() => import('./pages/dashboard/Automations/WorkflowAutomationsPage'));
const NotificationCenterPage = lazyWithRetry(() => import('./pages/dashboard/Notifications/NotificationCenterPage'));
const AIMemorySettingsPage = lazyWithRetry(() => import('./pages/dashboard/Settings/AIMemorySettingsPage'));
const AIMonitoringDashboardPage = lazyWithRetry(() => import('./pages/dashboard/Monitoring/AIMonitoringDashboardPage'));
const AutonomousCommandCenterPage = lazyWithRetry(() => import('./pages/dashboard/CommandCenter/AutonomousCommandCenterPage'));
const InvoicesPage = lazyWithRetry(() => import('./pages/dashboard/Finance/InvoicesPage'));
const DebitNotesPage = lazyWithRetry(() => import('./pages/dashboard/Finance/DebitNotesPage'));
const CreditNotesPage = lazyWithRetry(() => import('./pages/dashboard/Finance/CreditNotesPage'));
const CustomersPage = lazyWithRetry(() => import('./pages/dashboard/Customers/CustomersPage'));
const CustomerDetailsPage = lazyWithRetry(() => import('./pages/dashboard/Customers/CustomerDetailsPage'));
const DocumentsPage = lazyWithRetry(() => import('./pages/dashboard/Documents/DocumentsPage'));
import SettingsLayout from './layouts/SettingsLayout/SettingsLayout';
const SubscriptionPage = lazyWithRetry(() => import('./pages/dashboard/Settings/SubscriptionPage'));
const SchedulesPage = lazyWithRetry(() => import('./pages/dashboard/Schedules/SchedulesPage'));
const OperationalVesselSchedulePage = lazyWithRetry(() => import('./pages/dashboard/Schedules/OperationalVesselSchedulePage'));
const JitEventsPage = lazyWithRetry(() => import('./pages/dashboard/Schedules/JitEventsPage'));
const MscContractRatesPage = lazyWithRetry(() => import('./pages/dashboard/ContractRates/MscContractRatesPage'));
const MscReferentialPage = lazyWithRetry(() => import('./pages/dashboard/Referential/MscReferentialPage'));
const ApiConsumptionPage = lazyWithRetry(() => import('./pages/dashboard/ApiConsumption/ApiConsumptionPage'));
const EmailWorkspacePage = lazyWithRetry(() => import('./pages/dashboard/Communications/EmailWorkspacePage'));
const ConnectedAccountsPage = lazyWithRetry(() => import('./pages/dashboard/Communications/ConnectedAccountsPage'));
const OperationalAnalyticsDashboard = lazyWithRetry(() => import('./pages/dashboard/Communications/OperationalAnalyticsDashboard'));
const CommunicationsQaResultsPage = lazyWithRetry(() => import('./pages/dashboard/Communications/CommunicationsQaResultsPage'));

/** Branded workspace access restricted view for unauthorized attempts */
// Air-first release: shipping-line screens send people to the dashboard unless the ocean switch is on.
const oceanOnly = (element) => (OCEAN_CARRIERS_ENABLED ? element : <Navigate to="/dashboard" replace />);
const notesOnly = (element) => (ADJUSTMENT_NOTES_ENABLED ? element : <Navigate to="/dashboard/invoices" replace />);

function WorkspaceUnauthorized() {
  return (
    <div style={{
      background: '#FFFFFF',
      border: '1px solid #E2E8F0',
      borderRadius: '16px',
      padding: '48px 32px',
      textAlign: 'center',
      boxShadow: '0 1px 3px rgba(15, 23, 42, 0.03)',
      maxWidth: '560px',
      margin: '40px auto',
    }}>
      <div style={{
        width: '56px',
        height: '56px',
        borderRadius: '14px',
        background: '#FEF2F2',
        border: '1px solid #FEE2E2',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '1.6rem',
        margin: '0 auto 16px auto',
        color: '#DC2626'
      }}>
        🛡️
      </div>
      <div style={{
        fontSize: '0.72rem',
        fontWeight: 800,
        textTransform: 'uppercase',
        letterSpacing: '0.08em',
        color: '#DC2626',
        marginBottom: '6px',
      }}>
        Access Restricted
      </div>
      <h2 style={{ fontSize: '1.3rem', fontWeight: 800, color: '#0F172A', marginBottom: '8px' }}>
        Permission Required
      </h2>
      <p style={{ fontSize: '0.85rem', color: '#64748B', maxWidth: '420px', margin: '0 auto 24px auto', lineHeight: 1.5 }}>
        Your current workspace role does not have permission to access this resource. Please contact your organization administrator to request access.
      </p>
      <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
        <Link
          to="/dashboard"
          style={{
            background: '#0B192C',
            color: '#FFFFFF',
            borderRadius: '9px',
            padding: '9px 20px',
            fontSize: '0.82rem',
            fontWeight: 700,
            textDecoration: 'none',
          }}
        >
          ← Back to Dashboard
        </Link>
      </div>
    </div>
  );
}

/** 404 handler for routes under /dashboard/* that keeps the AppShell layout intact */
function DashboardNotFound() {
  return (
    <div style={{
      background: '#FFFFFF',
      border: '1px solid #E2E8F0',
      borderRadius: '16px',
      padding: '48px 32px',
      textAlign: 'center',
      boxShadow: '0 1px 3px rgba(15, 23, 42, 0.03)',
      maxWidth: '600px',
      margin: '40px auto',
    }}>
      <div style={{ fontSize: '3rem', fontWeight: 900, color: '#CBD5E1', marginBottom: '8px', lineHeight: 1 }}>
        404
      </div>
      <div style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748B', marginBottom: '8px' }}>
        LogisticsHQ Workspace
      </div>
      <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0F172A', marginBottom: '8px' }}>
        We couldn't find this workspace page.
      </h2>
      <p style={{ fontSize: '0.85rem', color: '#64748B', maxWidth: '380px', margin: '0 auto 24px auto', lineHeight: 1.5 }}>
        The URL you requested doesn't exist or is not available in your organization's subscription.
      </p>
      <Link
        to="/dashboard"
        style={{
          display: 'inline-block',
          background: 'linear-gradient(135deg, #2563EB 0%, #4F46E5 100%)',
          color: '#FFFFFF',
          borderRadius: '9px',
          padding: '9px 20px',
          fontSize: '0.82rem',
          fontWeight: 700,
          textDecoration: 'none',
        }}
      >
        ← Back to Dashboard
      </Link>
    </div>
  );
}
import './App.css';

/**
 * RootRedirect — intelligent root route behavior.
 */
function RootRedirect() {
  const { isBooting, isAuthenticated } = useAuth();
  if (isBooting) return <div className="boot-screen"><div className="auth-spinner" /></div>;

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Landing />;
}


/**
 * App.jsx — Root component with routing.
 *
 * All public pages are wrapped in PublicLayout (Navbar + Footer).
 * Each Route maps a URL path to a page component.
 *
 * Phase 2 note: RBAC is now provided via RBACProvider (inside AuthProvider).
 */




/** 404 Not Found page */
function NotFoundPage() {
  return (
    <section className="section-padding">
      <div className="container-sm text-center">
        <div style={{ fontSize: '5rem', fontWeight: 900, color: '#E2E8F0', marginBottom: '8px', lineHeight: 1 }}>404</div>
        <div className="section-label section-label-slate" style={{ marginBottom: '16px' }}>Page Not Found</div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: '#1E293B', marginBottom: '12px' }}>
          We couldn't find that page.
        </h1>
        <p style={{ color: '#64748B', maxWidth: '400px', margin: '0 auto 32px', lineHeight: 1.7 }}>
          The URL you visited doesn't exist. It may have moved or been renamed.
        </p>
        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link to="/" className="btn-primary" style={{ textDecoration: 'none' }}>← Go Home</Link>
          <Link to="/services" className="btn-secondary" style={{ textDecoration: 'none' }}>View Services</Link>
        </div>
      </div>
    </section>
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(() => {
    try {
      if (typeof window !== 'undefined') {
        const path = window.location.pathname;
        if (path.startsWith('/login') || path.startsWith('/signup') || path.startsWith('/dashboard') || path.startsWith('/auth')) {
          return false;
        }
      }
      return !sessionStorage.getItem('lhq_splash_shown');
    } catch {
      return false;
    }
  });

  const handleSplashComplete = () => {
    try {
      sessionStorage.setItem('lhq_splash_shown', 'true');
    } catch {}
    setShowSplash(false);
  };

  return (
    <>
      {showSplash && <SplashScreen onComplete={handleSplashComplete} />}
      <AuthProvider>
        <RBACProvider>
          <BrowserRouter>
            <ScrollToTop />
            <PageMeta />
            <Suspense fallback={<RouteFallback fullScreen />}>
            <Routes>

              {/* ── AUTH ROUTES (Split Panel Layout) ── */}
              <Route element={<PublicOnlyRoute />}>
                <Route element={<AuthLayout />}>
                  <Route path="/verify-email" element={<VerifyEmailPage />} />
                  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                  <Route path="/accept-invite" element={<AcceptInvitePage />} />
                  <Route path="/invite/accept" element={<AcceptInvitePage />} />
                </Route>

                {/* Standalone Auth Routes */}
                <Route path="/login" element={<LoginPage />} />
                <Route path="/auth/callback" element={<CallbackPage />} />
              </Route>

            {/* ── PRIVATE PROTECTED ROUTES ── */}
            <Route element={<ProtectedRoute />}>
              <Route element={<AppShell />}>
                {/* ── 1. OPERATIONS ── */}
                <Route path="/dashboard" element={<DashboardHome />} />
                <Route path="/dashboard/command-center" element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard/leads" element={<RequirePermission module="LEADS"><LeadsPage /></RequirePermission>} />
                <Route path="/dashboard/rfqs" element={<RequirePermission module="RFQS"><RFQPage /></RequirePermission>} />
                <Route path="/dashboard/rfqs/:id" element={<RequirePermission module="RFQS"><RFQDetailPage /></RequirePermission>} />
                <Route path="/dashboard/shipments" element={<RequirePermission module="SHIPMENTS"><ShipmentsPage /></RequirePermission>} />
                <Route path="/dashboard/shipments/:id" element={<RequirePermission module="SHIPMENTS"><ShipmentDetail /></RequirePermission>} />
                <Route path="/dashboard/bookings" element={<RequirePermission module="SHIPMENTS"><BookingsPage /></RequirePermission>} />
                <Route path="/dashboard/bookings/:bookingId" element={<RequirePermission module="SHIPMENTS"><BookingDetailPage /></RequirePermission>} />
                <Route path="/dashboard/tracking" element={<RequirePermission module="SHIPMENTS"><TrackingPage /></RequirePermission>} />
                <Route path="/dashboard/tracking/:shipmentId" element={<RequirePermission module="SHIPMENTS"><TrackingDetailPage /></RequirePermission>} />
                <Route path="/dashboard/schedules" element={oceanOnly(<RequirePermission module="SHIPMENTS"><SchedulesPage /></RequirePermission>)} />
                <Route path="/dashboard/operational-schedules" element={oceanOnly(<RequirePermission module="SHIPMENTS"><SchedulesPage defaultModule="operational" /></RequirePermission>)} />
                <Route path="/dashboard/operational-vessel-schedules" element={oceanOnly(<RequirePermission module="SHIPMENTS"><SchedulesPage defaultModule="operational" /></RequirePermission>)} />
                <Route path="/dashboard/jit-events" element={oceanOnly(<RequirePermission module="SHIPMENTS"><SchedulesPage defaultModule="jit" /></RequirePermission>)} />
                <Route path="/dashboard/jit-port-calls" element={oceanOnly(<RequirePermission module="SHIPMENTS"><SchedulesPage defaultModule="jit" /></RequirePermission>)} />
                <Route path="/dashboard/contract-rates" element={oceanOnly(<RequirePermission module="SHIPMENTS"><SchedulesPage defaultModule="contract_rates" /></RequirePermission>)} />
                <Route path="/dashboard/msc-contract-rates" element={oceanOnly(<RequirePermission module="SHIPMENTS"><SchedulesPage defaultModule="contract_rates" /></RequirePermission>)} />
                <Route path="/dashboard/one-contract-rates" element={oceanOnly(<RequirePermission module="SHIPMENTS"><SchedulesPage defaultModule="contract_rates" defaultCarrier="one" /></RequirePermission>)} />
                <Route path="/dashboard/referential" element={oceanOnly(<RequirePermission module="SHIPMENTS"><SchedulesPage defaultModule="referential" /></RequirePermission>)} />
                <Route path="/dashboard/msc-referential" element={oceanOnly(<RequirePermission module="SHIPMENTS"><SchedulesPage defaultModule="referential" /></RequirePermission>)} />
                <Route path="/dashboard/api-consumption" element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard/carrier-consumption" element={<Navigate to="/dashboard" replace />} />

                {/* ── 2. COMMERCIAL ── */}
                <Route path="/dashboard/quotations" element={<RequirePermission module="OPPORTUNITIES"><QuotationsPage /></RequirePermission>} />
                <Route path="/dashboard/rate-management" element={<RequirePermission module="RFQS"><RateManagementPage /></RequirePermission>} />
                <Route path="/dashboard/contracts" element={<RequirePermission module="DOCUMENTS"><ContractsPage /></RequirePermission>} />
                <Route path="/dashboard/contract-documents" element={<RequirePermission module="DOCUMENTS"><ContractDocumentsPage /></RequirePermission>} />
                <Route path="/dashboard/customers" element={<RequirePermission module="COMPANIES"><CustomersPage /></RequirePermission>} />
                <Route path="/dashboard/customers/:id" element={<RequirePermission module="COMPANIES"><CustomerDetailsPage /></RequirePermission>} />
                <Route path="/dashboard/companies" element={<RequirePermission module="COMPANIES"><CustomersPage /></RequirePermission>} />

                {/* ── 3. DOCUMENTS ── */}
                <Route path="/dashboard/documents" element={DOCUMENTS_LIBRARY_ENABLED ? <RequirePermission module="DOCUMENTS"><DocumentsPage /></RequirePermission> : <Navigate to="/dashboard/shipments" replace />} />
                <Route path="/dashboard/approvals" element={<RequirePermission module="DOCUMENTS"><ApprovalsPage /></RequirePermission>} />
                <Route path="/dashboard/recommendations" element={<Navigate to="/dashboard/documents" replace />} />
                <Route path="/dashboard/automations" element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard/notifications" element={<NotificationCenterPage />} />
                <Route path="/dashboard/ai-monitoring" element={<Navigate to="/dashboard" replace />} />

                {/* ── COMMUNICATIONS WORKSPACE (Task 3 & Task 17 & Task 20) ── */}
                <Route path="/dashboard/communications/email" element={<RequirePermission module="SETTINGS"><EmailWorkspacePage /></RequirePermission>} />
                <Route path="/dashboard/communications/accounts" element={<RequirePermission module="SETTINGS"><ConnectedAccountsPage /></RequirePermission>} />
                <Route path="/dashboard/communications/analytics" element={<RequirePermission module="SETTINGS"><OperationalAnalyticsDashboard /></RequirePermission>} />
                <Route path="/dashboard/communications/qa-results" element={<RequirePermission module="SETTINGS"><CommunicationsQaResultsPage /></RequirePermission>} />
                <Route path="/dashboard/communications/operations" element={<Navigate to="/dashboard/communications/analytics" replace />} />
                <Route path="/dashboard/communications" element={<Navigate to="/dashboard/communications/email" replace />} />

                {/* ── 4. FINANCE ── */}
                <Route path="/dashboard/invoices" element={<RequirePermission module="FINANCE"><InvoicesPage /></RequirePermission>} />
                <Route path="/dashboard/finance/invoices" element={<RequirePermission module="FINANCE"><InvoicesPage /></RequirePermission>} />
                <Route path="/dashboard/debit-notes" element={notesOnly(<RequirePermission module="FINANCE"><DebitNotesPage /></RequirePermission>)} />
                <Route path="/dashboard/credit-notes" element={notesOnly(<RequirePermission module="FINANCE"><CreditNotesPage /></RequirePermission>)} />
                <Route path="/dashboard/finance/credit-notes" element={notesOnly(<RequirePermission module="FINANCE"><CreditNotesPage /></RequirePermission>)} />
                <Route path="/dashboard/payments" element={<Navigate to="/dashboard/invoices" replace />} />
                <Route path="/dashboard/reports" element={<RequirePermission module="FINANCE"><ReportsPage /></RequirePermission>} />

                {/* ── 5. OUTREACH & TOOLS ── */}
                {/* Outreach campaigns are not offered for now; the code stays in pages/dashboard/Outreach. */}
                <Route path="/dashboard/outreach" element={<Navigate to="/dashboard/leads" replace />} />
                <Route path="/dashboard/market-insights" element={<Navigate to="/dashboard/rate-management" replace />} />
                <Route path="/dashboard/routes" element={<Navigate to="/dashboard/schedules" replace />} />
                <Route path="/dashboard/calculators" element={<Navigate to="/dashboard/rate-management" replace />} />

                {/* ── 6. ADMIN & SETTINGS ── */}
                <Route path="/dashboard/settings" element={<RequirePermission anyOf={[['SETTINGS', 'READ'], ['USERS', 'READ']]}><SettingsLayout /></RequirePermission>}>
                  <Route index element={<SettingsIndex />} />
                  
                  {/* SETTINGS */}
                  <Route path="company-profile" element={<RequirePermission module="SETTINGS"><CompanyProfilePage /></RequirePermission>} />
                  <Route path="company" element={<Navigate to="company-profile" replace />} />
                  <Route path="workspace" element={<RequirePermission module="SETTINGS"><WorkspaceSettingsPage /></RequirePermission>} />
                  <Route path="automations" element={<Navigate to="workspace" replace />} />
                  <Route path="memory" element={<Navigate to="workspace" replace />} />
                  <Route path="monitoring" element={<Navigate to="workspace" replace />} />
                  
                  {/* TEAM & ACCESS */}
                  <Route path="users" element={<RequirePermission module="USERS"><UsersPage /></RequirePermission>} />
                  <Route path="roles" element={<RequirePermission module="USERS"><RolesPage /></RequirePermission>} />
                  
                  {/* SECURITY */}
                  <Route path="audit-logs" element={<RequirePermission module="SETTINGS"><AuditLogsPage /></RequirePermission>} />
                  
                  {/* INTEGRATIONS */}
                  {/* External Integrations (SMS/email gateways, dead-letter queue) is an
                      internal tool, not for forwarders: out of the menu, old links go to
                      Carrier Integrations. The page itself is kept in the codebase. */}
                  <Route path="external-integrations" element={<Navigate to="../carrier-integrations" replace />} />
                  <Route path="carrier-integrations" element={oceanOnly(<RequirePermission module="SETTINGS"><CarrierIntegrationsPage /></RequirePermission>)} />
                  <Route path="carrier-consumption" element={<Navigate to="../carrier-integrations" replace />} />
                  <Route path="api-consumption" element={<Navigate to="../carrier-integrations" replace />} />
                  <Route path="email-settings" element={<RequirePermission module="SETTINGS"><EmailSettingsPage /></RequirePermission>} />
                  {/* BILLING */}
                  <Route path="subscription" element={<RequirePermission module="SETTINGS"><SubscriptionPage /></RequirePermission>} />
                  <Route path="billing-invoices" element={<Navigate to="/dashboard/invoices" replace />} />
                </Route>

                {/* Direct & legacy redirects for nested pages accessed directly */}
                <Route path="/dashboard/users" element={<Navigate to="/dashboard/settings/users" replace />} />
                <Route path="/dashboard/audit-logs" element={<Navigate to="/dashboard/settings/audit-logs" replace />} />
                <Route path="/dashboard/audit" element={<Navigate to="/dashboard/settings/audit-logs" replace />} />
                <Route path="/dashboard/ai/workforce" element={<Navigate to="/dashboard/ai-monitoring?tab=workforce" replace />} />
                <Route path="/dashboard/ai-workforce" element={<Navigate to="/dashboard/ai-monitoring?tab=workforce" replace />} />

                {/* ── 7. PERMISSION & 404 FALLBACKS WITHIN WORKSPACE ── */}
                <Route path="/dashboard/unauthorized" element={<WorkspaceUnauthorized />} />
                <Route path="/dashboard/*" element={<DashboardNotFound />} />
              </Route>
            </Route>

            {/* Direct convenience aliases for root workspace routes */}
            <Route path="/shipments" element={<Navigate to="/dashboard/shipments" replace />} />
            <Route path="/rfqs" element={<Navigate to="/dashboard/rfqs" replace />} />
            <Route path="/quotations" element={<Navigate to="/dashboard/quotations" replace />} />
            <Route path="/quotes" element={<Navigate to="/dashboard/quotations" replace />} />
            <Route path="/bookings" element={<Navigate to="/dashboard/bookings" replace />} />
            <Route path="/invoices" element={<Navigate to="/dashboard/invoices" replace />} />
            <Route path="/leads" element={<Navigate to="/dashboard/leads" replace />} />
            <Route path="/documents" element={<Navigate to="/dashboard/documents" replace />} />
            <Route path="/approvals" element={<Navigate to="/dashboard/approvals" replace />} />
            <Route path="/tracking" element={<Navigate to="/dashboard/tracking" replace />} />
            <Route path="/schedules" element={<Navigate to="/dashboard/schedules" replace />} />
            <Route path="/jit" element={<Navigate to="/dashboard/jit-events" replace />} />
            <Route path="/jit-events" element={<Navigate to="/dashboard/jit-events" replace />} />
            <Route path="/contract-rates" element={<Navigate to="/dashboard/contract-rates" replace />} />
            <Route path="/msc-contract-rates" element={<Navigate to="/dashboard/contract-rates" replace />} />
            <Route path="/one-contract-rates" element={<Navigate to="/dashboard/contract-rates?carrier=one" replace />} />
            <Route path="/api-consumption" element={<Navigate to="/dashboard" replace />} />
            <Route path="/carrier-consumption" element={<Navigate to="/dashboard" replace />} />
            <Route path="/settings" element={<Navigate to="/dashboard/settings/roles" replace />} />

            {/* All public pages wrapped in PublicLayout (Navbar + Footer) */}
            <Route element={<PublicLayout />}>
              <Route path="/" element={<RootRedirect />} />

              {/* Services */}
              <Route path="/services" element={<ProductHub kind="services" />} />
              {MODULES.map((m) => <Route key={m.path} path={m.path} element={<ProductPage path={m.path} />} />)}
              <Route path="/services/air-freight" element={<AirFreight />} />
              <Route path="/services/sea-freight" element={<SeaFreight />} />
              <Route path="/services/road-transport" element={<RoadTransport />} />
              <Route path="/services/customs" element={<CustomsBrokerage />} />
              <Route path="/services/rail-freight" element={<ComingSoonPage title="Rail Freight" icon="🚆" category="Services" />} />
              <Route path="/services/trade-finance" element={<ComingSoonPage title="Trade Finance" icon="🏦" category="Services" />} />
              <Route path="/services/insurance" element={<ComingSoonPage title="Insurance" icon="🛡️" category="Services" />} />
              <Route path="/services/documentation" element={<ComingSoonPage title="Documentation" icon="📄" category="Services" />} />
              <Route path="/coverage" element={<ComingSoonPage title="Coverage Map" icon="🌍" category="Resources" />} />

              {/* Solutions */}
              <Route path="/solutions" element={<ProductHub kind="solutions" />} />
              {[CARRIER_CONNECTIONS, ...TOOL_PAGES, ...TEAMS].map((m) => <Route key={m.path} path={m.path} element={<ProductPage path={m.path} />} />)}
              <Route path="/solutions/rfq" element={<RFQLanding />} />
              <Route path="/solutions/tracking" element={<ShipmentTracking />} />
              <Route path="/solutions/procurement" element={<ComingSoonPage title="Procurement" icon="🛒" category="Solutions" />} />
              <Route path="/solutions/route" element={<ComingSoonPage title="Route Optimization" icon="🛣️" category="Solutions" />} />
              <Route path="/solutions/analytics" element={<ComingSoonPage title="Analytics" icon="📊" category="Solutions" />} />
              <Route path="/solutions/reporting" element={<ComingSoonPage title="Reporting" icon="📑" category="Solutions" />} />
              <Route path="/solutions/api" element={<ComingSoonPage title="API Access" icon="🔗" category="Integrations" />} />
              <Route path="/solutions/erp" element={<ComingSoonPage title="ERP Integration" icon="🔄" category="Integrations" />} />
              <Route path="/solutions/webhooks" element={<ComingSoonPage title="Webhooks" icon="📡" category="Integrations" />} />
              <Route path="/solutions/edi" element={<ComingSoonPage title="EDI Support" icon="🧩" category="Integrations" />} />

              {/* Blog */}
              <Route path="/blog" element={<BlogPage />} />
              <Route path="/blog/engineering" element={<BlogPage category="engineering" />} />
              <Route path="/blog/design" element={<BlogPage category="design" />} />
              <Route path="/blog/industry" element={<BlogPage category="industry" />} />

              {/* Company */}
              <Route path="/about" element={<About />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/platform" element={<Navigate to="/services" replace />} />
              <Route path="/demo" element={<RequestDemoPage />} />
              <Route path="/request-demo" element={<Navigate to="/demo" replace />} />
              {/* Accounts are created by LogisticsHQ from the support portal; visitors request a demo. */}
              <Route path="/signup" element={<Navigate to="/demo" replace />} />

              {/* Phase 2 auth routes removed from here (handled above) */}

              {/* Functional route redirects */}
              <Route path="/products" element={<Navigate to="/services" replace />} />
              <Route path="/partners" element={<Navigate to="/contact" replace />} />
              <Route path="/resources" element={<Navigate to="/blog" replace />} />
              <Route path="/track" element={<Navigate to="/solutions/tracking" replace />} />

              {/* Trade Intelligence - Guides */}
              <Route path="/trade-intelligence" element={<TradeIntelligenceHubPage />} />
              <Route path="/knowledge" element={<Navigate to="/trade-intelligence" replace />} />
              <Route path="/knowledge/incoterms" element={<IncotermsPage />} />
              <Route path="/knowledge/air-freight" element={<AirFreightPage />} />
              <Route path="/knowledge/sea-freight" element={<SeaFreightGuidePage />} />
              <Route path="/knowledge/customs" element={<CustomsClearanceGuidePage />} />
              <Route path="/knowledge/documentation" element={<DocumentationGuidePage />} />
              <Route path="/knowledge/import-export" element={<ImportExportBasicsPage />} />

              {/* Trade Intelligence - Calculators */}
              <Route path="/tools/cbm-calculator" element={<CbmCalculatorPage />} />
              <Route path="/tools/volumetric-weight" element={<VolumetricWeightPage />} />
              <Route path="/tools/duty-calculator" element={<DutyCalculatorPage />} />
              <Route path="/tools/transit-time" element={<TransitTimePage />} />
              <Route path="/tools/freight-cost" element={<FreightCostPage />} />
              <Route path="/tools/container-load" element={<ContainerLoadPage />} />

              {/* Trade Intelligence - References */}
              <Route path="/reference/container-sizes" element={<ContainerSizesPage />} />
              <Route path="/reference/ports" element={<PortDirectoryPage />} />
              <Route path="/reference/airports" element={<AirportDirectoryPage />} />
              <Route path="/reference/hsn-codes" element={<HsnCodesPage />} />
              <Route path="/reference/dangerous-goods" element={<DangerousGoodsPage />} />
              <Route path="/reference/trade-profiles" element={<TradeProfilesPage />} />

              {/* Trade Intelligence - Insights */}
              <Route path="/insights/trends" element={<ComingSoonPage />} />
              <Route path="/insights/market-updates" element={<ComingSoonPage />} />
              <Route path="/insights/news" element={<ComingSoonPage />} />
              <Route path="/insights/reports" element={<ComingSoonPage />} />
              <Route path="/insights/benchmarks" element={<ComingSoonPage />} />
              <Route path="/insights/cases" element={<ComingSoonPage />} />

              {/* Trade Intelligence - Coming Soon Fallback */}
              <Route path="/trade-intelligence/coming-soon" element={<Navigate to="/trade-intelligence" replace />} />

              {/* 404 fallback */}
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
            </Suspense>
        </BrowserRouter>
      </RBACProvider>
    </AuthProvider>
  </>
  );
}
