import {
  Home,
  Inbox,
  Users,
  FileText,
  Ship,
  Folder,
  CreditCard,
  Settings,
} from 'lucide-react';

/**
 * The dashboard's navigation, in the order a freight forwarder works:
 * enquiry → quote → shipment → documents → billing.
 *
 * Each area is one sidebar link. Its `tabs` are the pages inside it and appear
 * as tabs at the top of the page. `match` lists extra path prefixes (detail
 * pages, older addresses) that belong to the tab.
 */
export const NAV_AREAS = [
  {
    id: 'home',
    label: 'Home',
    Icon: Home,
    hint: 'What needs your attention today',
    tabs: [{ path: '/dashboard', label: 'Today', exact: true }],
  },
  {
    id: 'inbox',
    label: 'Inbox',
    Icon: Inbox,
    hint: 'Customer emails in one place',
    tabs: [
      { path: '/dashboard/communications/email', label: 'Emails', module: 'SETTINGS' },
      { path: '/dashboard/communications/accounts', label: 'Connected mailboxes', module: 'SETTINGS' },
      { path: '/dashboard/communications/analytics', label: 'Sync status', module: 'SETTINGS' },
    ],
  },
  {
    id: 'customers',
    label: 'Customers',
    Icon: Users,
    hint: 'Your customers and new leads',
    tabs: [
      { path: '/dashboard/customers', label: 'Customers', module: 'COMPANIES', match: ['/dashboard/companies'] },
      { path: '/dashboard/leads', label: 'Leads', module: 'LEADS', badgeKey: 'open_leads' },
      { path: '/dashboard/outreach', label: 'Email campaigns', module: 'OUTREACH' },
    ],
  },
  {
    id: 'quotes',
    label: 'Quotes',
    Icon: FileText,
    hint: 'Price enquiries and quotes you send',
    badgeKey: 'open_rfqs',
    tabs: [
      { path: '/dashboard/rfqs', label: 'Enquiries (RFQs)', module: 'RFQS', badgeKey: 'open_rfqs' },
      { path: '/dashboard/quotations', label: 'Quotes sent', module: 'OPPORTUNITIES' },
      { path: '/dashboard/rate-management', label: 'Carrier rates', module: 'RFQS' },
    ],
  },
  {
    id: 'shipments',
    label: 'Shipments',
    Icon: Ship,
    hint: 'Bookings, live shipments and tracking',
    badgeKey: 'active_shipments',
    tabs: [
      { path: '/dashboard/shipments', label: 'Shipments', module: 'SHIPMENTS', badgeKey: 'active_shipments' },
      { path: '/dashboard/bookings', label: 'Bookings', module: 'SHIPMENTS' },
      { path: '/dashboard/tracking', label: 'Track', module: 'SHIPMENTS' },
      {
        path: '/dashboard/schedules',
        label: 'Sailing schedules',
        module: 'SHIPMENTS',
        match: [
          '/dashboard/operational-schedules',
          '/dashboard/operational-vessel-schedules',
          '/dashboard/jit-events',
          '/dashboard/jit-port-calls',
          '/dashboard/contract-rates',
          '/dashboard/msc-contract-rates',
          '/dashboard/one-contract-rates',
          '/dashboard/referential',
          '/dashboard/msc-referential',
        ],
      },
    ],
  },
  {
    id: 'documents',
    label: 'Documents',
    Icon: Folder,
    hint: 'Shipping documents, contracts and approvals',
    tabs: [
      { path: '/dashboard/documents', label: 'Documents', module: 'DOCUMENTS' },
      { path: '/dashboard/contracts', label: 'Contracts', module: 'DOCUMENTS', match: ['/dashboard/contract-documents'] },
      { path: '/dashboard/approvals', label: 'Approvals', module: 'DOCUMENTS' },
    ],
  },
  {
    id: 'billing',
    label: 'Billing',
    Icon: CreditCard,
    hint: 'Invoices, notes and reports',
    tabs: [
      { path: '/dashboard/invoices', label: 'Invoices', module: 'FINANCE', match: ['/dashboard/finance/invoices', '/dashboard/payments'] },
      { path: '/dashboard/debit-notes', label: 'Debit notes', module: 'FINANCE' },
      { path: '/dashboard/credit-notes', label: 'Credit notes', module: 'FINANCE', match: ['/dashboard/finance/credit-notes'] },
      { path: '/dashboard/reports', label: 'Reports', module: 'FINANCE' },
      { path: '/dashboard/overview', label: 'Business overview', module: 'FINANCE' },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    Icon: Settings,
    hint: 'Your company, team and preferences',
    tabs: [
      { path: '/dashboard/settings', label: 'Settings', anyOf: [['SETTINGS', 'READ'], ['USERS', 'READ']], match: ['/dashboard/users', '/dashboard/notifications'] },
    ],
  },
];

function pathMatches(pathname, prefix, exact) {
  const p = (pathname || '').replace(/\/+$/, '') || '/';
  if (exact) return p === prefix;
  return p === prefix || p.startsWith(`${prefix}/`);
}

/** Whether a tab owns the given path (itself, its detail pages or extra matches). */
export function tabMatches(tab, pathname) {
  if (pathMatches(pathname, tab.path, tab.exact)) return true;
  return (tab.match || []).some((m) => pathMatches(pathname, m, false));
}

/** Whether the user can open a tab. */
export function canOpenTab(tab, can) {
  if (tab.anyOf) return tab.anyOf.some(([m, a]) => can(m, a));
  if (!tab.module) return true;
  return can(tab.module, tab.action || 'READ');
}

/** The tabs of an area the user can open. */
export function visibleTabs(area, can) {
  return area.tabs.filter((t) => canOpenTab(t, can));
}

/** The areas the user can open, each with only its visible tabs. */
export function visibleAreas(can) {
  return NAV_AREAS
    .map((area) => ({ ...area, tabs: visibleTabs(area, can) }))
    .filter((area) => area.tabs.length > 0);
}

/** The area and tab for the current path, or null. */
export function findLocation(pathname, areas = NAV_AREAS) {
  for (const area of areas) {
    const tab = area.tabs.find((t) => tabMatches(t, pathname));
    if (tab) return { area, tab };
  }
  return null;
}
