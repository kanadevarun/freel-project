import { describe, it, expect } from 'vitest';
import { NAV_AREAS, findLocation, visibleAreas, tabMatches } from '../../layouts/AppShell/navConfig';

const canAll = () => true;
const canOnly = (perms) => (m, a) => perms.includes(`${m}:${a}`);

describe('navConfig', () => {
  it('has eight plain areas in workflow order', () => {
    expect(NAV_AREAS.map((a) => a.label)).toEqual([
      'Home', 'Inbox', 'Customers', 'Quotes', 'Shipments', 'Documents', 'Billing', 'Settings',
    ]);
  });

  it('every tab path is unique', () => {
    const paths = NAV_AREAS.flatMap((a) => a.tabs.map((t) => t.path));
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('finds the area for list, detail and older pages', () => {
    expect(findLocation('/dashboard').area.id).toBe('home');
    expect(findLocation('/dashboard/shipments/42').tab.label).toBe('Shipments');
    expect(findLocation('/dashboard/rfqs/7').area.id).toBe('quotes');
    expect(findLocation('/dashboard/jit-events').tab.label).toBe('Sailing schedules');
    expect(findLocation('/dashboard/settings/users').area.id).toBe('settings');
  });

  it('does not treat a longer word as the same page', () => {
    expect(tabMatches({ path: '/dashboard/contracts' }, '/dashboard/contract-rates')).toBe(false);
  });

  it('home only matches the exact address', () => {
    expect(findLocation('/dashboard/unknown-page')).toBeNull();
  });

  it('hides areas and tabs the user cannot open', () => {
    const sales = visibleAreas(canOnly(['LEADS:READ', 'COMPANIES:READ', 'RFQS:READ', 'SHIPMENTS:READ']));
    const ids = sales.map((a) => a.id);
    expect(ids).toContain('quotes');
    expect(ids).not.toContain('billing');
    expect(ids).not.toContain('settings');
    const quotes = sales.find((a) => a.id === 'quotes');
    expect(quotes.tabs.map((t) => t.label)).toEqual(['Enquiries (RFQs)', 'Carrier rates']);
  });

  it('shows everything to a full-access user', () => {
    expect(visibleAreas(canAll)).toHaveLength(NAV_AREAS.length);
  });
});
