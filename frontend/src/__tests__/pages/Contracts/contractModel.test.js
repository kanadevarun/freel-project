import { describe, it, expect } from 'vitest';
import { effectiveContractStatus, contractOverview } from '../../../pages/dashboard/Contracts/contractModel';

const TODAY = '2026-12-23';
const C = [
  { id: 1, status: 'ACTIVE', expiry_date: '2027-06-30', contract_value: 1000 },
  { id: 2, status: 'ACTIVE', expiry_date: '2027-01-10', contract_value: 500 }, // ends within 30 days
  { id: 3, status: 'ACTIVE', expiry_date: '2026-09-28', contract_value: 400 }, // saved active, already expired
  { id: 4, status: 'EXPIRED', expiry_date: '2025-08-01' },
  { id: 5, status: 'DRAFT' },
  { id: 6, status: 'ACTIVE', expiry_date: '2027-03-01', archived_at: '2026-12-01' },
];

describe('contract status by date', () => {
  it('treats an active contract past its expiry date as expired', () => {
    expect(effectiveContractStatus(C[2], TODAY)).toBe('EXPIRED');
    expect(effectiveContractStatus(C[0], TODAY)).toBe('ACTIVE');
    expect(effectiveContractStatus({ status: 'ACTIVE', expiry_date: TODAY }, TODAY)).toBe('ACTIVE');
    expect(effectiveContractStatus(C[5], TODAY)).toBe('ARCHIVED');
  });

  it('counts the overview like the backend', () => {
    expect(contractOverview(C, TODAY)).toEqual({
      total_contracts: 5,
      active_contracts: 2,
      expired_contracts: 2,
      draft_contracts: 1,
      expiring_soon: 1,
      total_value: 1500,
    });
  });
});
