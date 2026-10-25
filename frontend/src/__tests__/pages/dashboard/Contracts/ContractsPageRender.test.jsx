import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ContractsPage from '../../../../pages/dashboard/Contracts/ContractsPage';
import { contractsService } from '../../../../services/contractsService';

vi.mock('../../../../services/contractsService', () => ({
  contractsService: {
    getOverview: vi.fn(),
    listContracts: vi.fn(),
    archiveContract: vi.fn(),
    getContract: vi.fn(),
    getContractRates: vi.fn(),
    getContractDocuments: vi.fn(),
    getContractLifecycleEvents: vi.fn(),
  },
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));

describe('ContractsPage Simplified Workflow & Robust Rendering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders simplified header, 3 summary cards, 4 category filters, and compact table', async () => {
    contractsService.getOverview.mockResolvedValue({
      total_contracts: 4,
      active_contracts: 3,
      expiring_soon: 1,
    });

    contractsService.listContracts.mockResolvedValue({
      success: true,
      data: {
        contracts: [
          {
            id: 101,
            contract_name: 'Maersk 2026 Global Freight Master Service Agreement',
            contract_reference: 'CNT-2026-MSK-01',
            party_name: 'Maersk Line',
            transport_mode: 'OCEAN',
            contract_type: 'CARRIER_MSA',
            status: 'ACTIVE',
            effective_date: '2026-01-01',
            expiry_date: '2026-12-31',
          },
        ],
        total: 1,
      },
      contracts: [
        {
          id: 101,
          contract_name: 'Maersk 2026 Global Freight Master Service Agreement',
          contract_reference: 'CNT-2026-MSK-01',
          party_name: 'Maersk Line',
          transport_mode: 'OCEAN',
          contract_type: 'CARRIER_MSA',
          status: 'ACTIVE',
          effective_date: '2026-01-01',
          expiry_date: '2026-12-31',
        },
      ],
    });

    render(<ContractsPage />);

    // 1. Header
    expect(screen.getByTestId('contracts-page-title')).toHaveTextContent('Contracts');
    expect(screen.getByText('Manage customer agreements, carrier contracts and vendor agreements.')).toBeInTheDocument();
    expect(screen.getByText('New Contract')).toBeInTheDocument();

    // 2. 3 Summary Cards
    expect(screen.getByText('Total Contracts')).toBeInTheDocument();
    expect(screen.getByText('Active Contracts')).toBeInTheDocument();
    expect(screen.getByText('Expiring Soon')).toBeInTheDocument();

    // 3. 4 Category Filters
    expect(screen.getByText('All Contracts')).toBeInTheDocument();
    expect(screen.getByText('Customer Contracts')).toBeInTheDocument();
    expect(screen.getByText('Carrier Agreements')).toBeInTheDocument();
    expect(screen.getByText('Vendor Contracts')).toBeInTheDocument();

    // 4. Contract Table Row
    await waitFor(() => {
      expect(screen.getByText('Maersk 2026 Global Freight Master Service Agreement')).toBeInTheDocument();
      expect(screen.getByText('CNT-2026-MSK-01')).toBeInTheDocument();
      expect(screen.getByText('Maersk Line')).toBeInTheDocument();
    });
  });
});
