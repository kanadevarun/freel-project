import { describe, it, expect } from 'vitest';
import { listCustomers, customerKpis, matchesCustomer, healthStatusFromScore } from '../../../pages/dashboard/Customers/customerModel';

const C = [
  { id: 1, name: 'Apex Global', status: 'ACTIVE', customer_type: 'SHIPPER', country: 'United States', health_score: 92 },
  { id: 2, name: 'Nordic Freight', status: 'ACTIVE', customer_type: 'CONSIGNEE', country: 'Sweden', health_score: 55, contact_email: 'astrid@nordic.se' },
  { id: 3, name: 'Bharat Tech', status: 'AT_RISK', customer_type: 'SHIPPER', country: 'India', health_score: 70 },
  { id: 4, name: 'Old Co', status: 'CHURNED', customer_type: 'SHIPPER', country: 'India', health_score: 20, archived_at: '2026-01-01' },
];

describe('customer list rules', () => {
  it('filters by status, type, country and search, and hides archived', () => {
    expect(listCustomers(C, { status: 'ACTIVE' }).total).toBe(2);
    expect(listCustomers(C, { customer_type: 'SHIPPER' }).customers.map((c) => c.id)).toEqual([1, 3]);
    expect(listCustomers(C, { country: 'India' }).total).toBe(1);
    expect(listCustomers(C, { search: 'astrid' }).customers.map((c) => c.id)).toEqual([2]);
    expect(listCustomers(C, { status: 'ALL', customer_type: 'ALL', country: 'ALL' }).total).toBe(3);
    expect(matchesCustomer(C[3], { include_archived: true })).toBe(true);
  });

  it('pages results and keeps the full total', () => {
    const r = listCustomers(C, { limit: 2, page: 2 });
    expect(r.total).toBe(3);
    expect(r.customers.map((c) => c.id)).toEqual([3]);
  });

  it('counts KPIs the same way as the backend', () => {
    expect(customerKpis(C)).toEqual({
      total_customers: 3,
      active_customers: 2,
      with_active_contracts: 0,
      total_revenue_ytd: 0,
      requiring_attention: 2, // Nordic (score 55) and Bharat (at risk)
    });
  });

  it('maps health scores to the backend thresholds', () => {
    expect([92, 80, 79, 60, 59, 30, 29].map(healthStatusFromScore)).toEqual(['HEALTHY', 'HEALTHY', 'WATCH', 'WATCH', 'AT_RISK', 'AT_RISK', 'CRITICAL']);
  });
});
