import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreditNotesPage from '../../../../pages/dashboard/Finance/CreditNotesPage';
import api from '../../../../services/api';
import { generateCreditNotePDF } from '../../../../pages/dashboard/Finance/utils/creditNotePdfGenerator';

vi.mock('../../../../pages/dashboard/Finance/utils/creditNotePdfGenerator', () => ({
  generateCreditNotePDF: vi.fn(),
}));

vi.mock('../../../../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  },
}));

describe('CreditNotesPage Component', () => {
  const mockCreditNotes = [
    {
      id: 451,
      credit_note_number: 'CN-2026-001',
      reference_invoice: 'INV-2026-001',
      customer_name: 'Apex Global Logistics Corp',
      shipment_reference: 'SH-2026-001',
      total_amount: 100.0,
      currency: 'USD',
      status: 'ISSUED',
      reason_for_credit: 'Correction / agreed reduction in charges',
      date: '2026-10-23',
    },
    {
      id: 452,
      credit_note_number: 'CN-2026-002',
      reference_invoice: 'INV-2026-002',
      customer_name: 'Nordic Freight Dynamics AB',
      shipment_reference: 'SH-2026-002',
      total_amount: 150.0,
      currency: 'USD',
      status: 'DRAFT',
      reason_for_credit: 'Volume rebate discount application',
      date: '2026-10-24',
    },
  ];

  const mockStats = {
    total_credit_notes: 2,
    total_issued: 1,
    total_draft: 1,
    total_void: 0,
    total_credit_amount: 250.0,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url.includes('/stats') || url.includes('/summary')) {
        return Promise.resolve({ data: mockStats });
      }
      return Promise.resolve({
        credit_notes: mockCreditNotes,
        total: 2,
      });
    });
  });

  it('renders page header and credit notes records', async () => {
    render(<CreditNotesPage />);

    expect(screen.getByText('Commercial Credit Notes')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('CN-2026-001')).toBeInTheDocument();
      expect(screen.getByText('CN-2026-002')).toBeInTheDocument();
    });
  });

  it('filters by status', async () => {
    render(<CreditNotesPage />);

    await waitFor(() => {
      expect(screen.getByText('CN-2026-001')).toBeInTheDocument();
    });

    const draftBtn = screen.getByRole('button', { name: /^DRAFT$/i });
    fireEvent.click(draftBtn);

    await waitFor(() => {
      expect(screen.queryByText('CN-2026-001')).not.toBeInTheDocument();
      expect(screen.getByText('CN-2026-002')).toBeInTheDocument();
    });
  });

  it('opens details drawer on row click', async () => {
    render(<CreditNotesPage />);

    await waitFor(() => {
      expect(screen.getByText('CN-2026-001')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('CN-2026-001'));

    await waitFor(() => {
      expect(screen.getByText('Total Credit Amount')).toBeInTheDocument();
      expect(screen.getByTestId('cn-hero-amount')).toBeInTheDocument();
      expect(screen.getByTestId('cn-hero-amount')).toHaveTextContent('100.00');
      expect(screen.getByText('Reason for Credit')).toBeInTheDocument();
    });
  });

  it('triggers PDF generation when download button is clicked', async () => {
    render(<CreditNotesPage />);

    await waitFor(() => {
      expect(screen.getByText('CN-2026-001')).toBeInTheDocument();
    });

    const downloadBtns = screen.getAllByTitle('Download PDF');
    expect(downloadBtns.length).toBeGreaterThan(0);

    fireEvent.click(downloadBtns[0]);

    expect(generateCreditNotePDF).toHaveBeenCalledWith(
      expect.objectContaining({ credit_note_number: 'CN-2026-001' }),
      'download'
    );
  });
});
