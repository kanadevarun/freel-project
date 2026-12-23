import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ContractsPage from '../../../../pages/dashboard/Contracts/ContractsPage';
import ContractDrawer from '../../../../pages/dashboard/Contracts/ContractDrawer';
import ContractForm from '../../../../pages/dashboard/Contracts/ContractForm';
import { contractsService } from '../../../../services/contractsService';
import { customerService } from '../../../../services/customerService';

vi.mock('../../../../services/contractsService', () => ({
  contractsService: {
    getOverview: vi.fn(),
    listContracts: vi.fn(),
    getContract: vi.fn(),
    createContract: vi.fn(),
    updateContract: vi.fn(),
    archiveContract: vi.fn(),
    getContractRates: vi.fn(),
    getContractDocuments: vi.fn(),
    getContractLifecycleEvents: vi.fn(),
    uploadContract: vi.fn(),
  },
}));

vi.mock('../../../../services/customerService', () => ({
  customerService: {
    getCustomers: vi.fn(),
  },
}));

vi.mock('../../../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { full_name: 'Varun Kanade', email: 'varun@logisticshq.in' },
  }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));

const mockContracts = [
  {
    id: 101,
    contract_name: 'Maersk Global Service Agreement 2026',
    contract_reference: 'CNT-2026-MSK-01',
    party_name: 'Maersk Line',
    transport_mode: 'OCEAN',
    contract_type: 'CARRIER_AGREEMENT',
    status: 'ACTIVE',
    currency: 'USD',
    contract_value: 1250000,
    effective_date: '2026-01-01',
    expiry_date: '2026-12-31',
    owner: 'Varun Kanade',
    notes: 'Net 30 payment terms, 14 free days origin',
  },
  {
    id: 102,
    contract_name: 'Apex Global Shipper Agreement',
    contract_reference: 'CNT-2026-APX-02',
    party_name: 'Apex Global Logistics Corp',
    transport_mode: 'OCEAN',
    contract_type: 'CUSTOMER_SLA',
    status: 'ACTIVE',
    currency: 'USD',
    contract_value: 500000,
    effective_date: '2026-02-01',
    expiry_date: '2026-11-05',
    owner: 'Varun Kanade',
    notes: 'Guaranteed space allocation',
  },
  {
    id: 103,
    contract_name: 'Apex Drayage Vendor Agreement',
    contract_reference: 'CNT-2026-DRY-03',
    party_name: 'Apex Drayage & Intermodal',
    transport_mode: 'ROAD',
    contract_type: 'VENDOR_CONTRACT',
    status: 'DRAFT',
    currency: 'USD',
    contract_value: 150000,
    effective_date: '2026-11-01',
    expiry_date: '2027-10-31',
    owner: 'Varun Kanade',
  },
];

describe('Contracts Module End-to-End Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    contractsService.getOverview.mockResolvedValue({
      total_contracts: 3,
      active_contracts: 2,
      expiring_soon: 1,
    });
    contractsService.listContracts.mockResolvedValue({
      contracts: mockContracts,
      total: 3,
    });
    customerService.getCustomers.mockResolvedValue({
      customers: [
        { id: 201, company_name: 'Apex Global Logistics Corp', name: 'Apex Global Logistics Corp' },
        { id: 202, company_name: 'Nordic Trans Solutions AB', name: 'Nordic Trans Solutions AB' },
      ],
    });
  });

  it('1. Listing Page renders 3 summary cards, category pills, and table', async () => {
    render(<ContractsPage />);

    expect(screen.getByTestId('contracts-page-title')).toHaveTextContent('Contracts');
    expect(screen.getByText('Manage customer agreements, carrier contracts and vendor agreements.')).toBeInTheDocument();
    
    // 3 Summary Cards
    expect(screen.getByText('Total Contracts')).toBeInTheDocument();
    expect(screen.getByText('Active Contracts')).toBeInTheDocument();
    expect(screen.getByText('Expiring Soon')).toBeInTheDocument();

    // 4 Categories
    expect(screen.getByText('All Contracts')).toBeInTheDocument();
    expect(screen.getByText('Customer Contracts')).toBeInTheDocument();
    expect(screen.getByText('Carrier Agreements')).toBeInTheDocument();
    expect(screen.getByText('Vendor Contracts')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Maersk Global Service Agreement 2026')).toBeInTheDocument();
      expect(screen.getByText('Apex Global Shipper Agreement')).toBeInTheDocument();
      expect(screen.getByText('Apex Drayage Vendor Agreement')).toBeInTheDocument();
    });
  });

  it('2. Category selection triggers filtered query to backend', async () => {
    render(<ContractsPage />);

    await waitFor(() => {
      expect(screen.getByText('Customer Contracts')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Customer Contracts'));

    await waitFor(() => {
      expect(contractsService.listContracts).toHaveBeenCalledWith(
        expect.objectContaining({ contract_type: 'CUSTOMER_SLA' })
      );
    });
  });

  it('3. ContractDrawer displays 3 primary tabs and loads rates and documents', async () => {
    contractsService.getContractRates.mockResolvedValue([
      {
        id: 'r-1',
        origin_port: 'Shanghai',
        destination_port: 'Rotterdam',
        transport_mode: 'OCEAN',
        equipment_type: '40HC',
        base_rate: 1850,
        currency: 'USD',
        valid_from: '2026-01-01',
        valid_to: '2026-12-31',
      }
    ]);
    contractsService.getContractDocuments.mockResolvedValue([
      {
        id: 'doc-1',
        document_name: 'Maersk_MSA_2026.pdf',
        document_type: 'MASTER_AGREEMENT',
        file_size_bytes: 250000,
        created_at: '2026-01-01T00:00:00Z',
      }
    ]);
    contractsService.getContractLifecycleEvents.mockResolvedValue([
      {
        id: 'ev-1',
        event_type: 'CREATED',
        description: 'Agreement registered',
        performed_by: 'Varun Kanade',
        created_at: '2026-01-01T00:00:00Z',
      }
    ]);

    render(
      <ContractDrawer
        contract={mockContracts[0]}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onUpdate={vi.fn()}
      />
    );

    // Overview Tab
    expect(screen.getByText('Maersk Global Service Agreement 2026')).toBeInTheDocument();
    expect(screen.getByText('Commercial Agreement Details')).toBeInTheDocument();
    expect(screen.getByText('Net 30 payment terms, 14 free days origin')).toBeInTheDocument();

    // Switch to Rates Tab
    fireEvent.click(screen.getByText(/Rates & Charges/i));
    await waitFor(() => {
      expect(contractsService.getContractRates).toHaveBeenCalledWith(101);
      expect(screen.getByText('Shanghai')).toBeInTheDocument();
      expect(screen.getByText('Rotterdam')).toBeInTheDocument();
    });

    // Switch to Documents & History Tab
    fireEvent.click(screen.getByText('Documents & History'));
    await waitFor(() => {
      expect(screen.getByText('Maersk_MSA_2026.pdf')).toBeInTheDocument();
      expect(screen.getByText('Agreement registered')).toBeInTheDocument();
    });
  });

  it('4. ContractForm validates required fields and submits valid payload', async () => {
    contractsService.createContract.mockResolvedValue({ id: 104, success: true });
    const onSuccess = vi.fn();

    render(<ContractForm contract={null} onClose={vi.fn()} onSuccess={onSuccess} />);

    // Attempt submit with empty fields
    const submitBtn = screen.getByRole('button', { name: /create contract/i });
    fireEvent.click(submitBtn);

    // Shows validation error
    await waitFor(() => {
      expect(screen.getByText('Contract name is required')).toBeInTheDocument();
    });

    // Fill valid data
    const nameInput = screen.getByPlaceholderText(/Asia-Pacific Annual Shipper Agreement/i);
    fireEvent.change(nameInput, { target: { value: 'New Test Agreement 2026' } });

    const expiryInput = screen.getByLabelText(/Expiry Date/i);
    fireEvent.change(expiryInput, { target: { value: '2026-12-31' } });

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(contractsService.createContract).toHaveBeenCalledWith(
        expect.objectContaining({
          contract_name: 'New Test Agreement 2026',
          expiry_date: '2026-12-31',
        })
      );
      expect(onSuccess).toHaveBeenCalled();
    });
  });
});
