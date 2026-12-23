import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import RFQList from '../../../pages/dashboard/RFQ/RFQList';

describe('RFQList Component', () => {
  it('renders loading state with skeleton boxes', () => {
    render(
      <MemoryRouter>
        <RFQList isLoading={true} rfqs={[]} onRowClick={() => {}} />
      </MemoryRouter>
    );
    expect(document.querySelectorAll('.skeleton-row').length).toBeGreaterThan(0);
  });

  it('renders empty state when no rfqs are provided', () => {
    render(
      <MemoryRouter>
        <RFQList isLoading={false} rfqs={[]} onRowClick={() => {}} />
      </MemoryRouter>
    );
    expect(screen.getByText('No RFQs yet')).toBeInTheDocument();
  });

  it('shows a no-match state, not the first-time hero, when filters hide everything', () => {
    const onClear = vi.fn();
    render(
      <MemoryRouter>
        <RFQList isLoading={false} rfqs={[]} hasFilters onClearFilters={onClear} />
      </MemoryRouter>
    );
    expect(screen.getByText('No RFQs match')).toBeInTheDocument();
    expect(screen.queryByText('No RFQs yet')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Show all RFQs'));
    expect(onClear).toHaveBeenCalled();
  });

  it('does not invent an Incoterm when none is set', () => {
    render(
      <MemoryRouter>
        <RFQList isLoading={false} rfqs={[{ id: 9, rfq_number: 'RFQ-9', stage: 'WON', origin: 'INNSA', destination: 'DEHAM', items_count: 0 }]} />
      </MemoryRouter>
    );
    expect(screen.getByText('Not set')).toBeInTheDocument();
    expect(screen.queryByText('FOB')).not.toBeInTheDocument();
    expect(screen.getByText('Won')).toBeInTheDocument();
  });

  it('renders table with data and handles row clicks', () => {
    const mockRfqs = [
      {
        id: 1,
        rfq_number: 'RFQ-2026-001',
        customer_id: 99,
        stage: 'STAGE_RFQ_CREATED',
        origin: 'Miami',
        destination: 'London',
        items: []
      }
    ];

    const handleClick = vi.fn();
    render(
      <MemoryRouter>
        <RFQList isLoading={false} rfqs={mockRfqs} onRowClick={handleClick} />
      </MemoryRouter>
    );

    expect(screen.getByText('RFQ-2026-001')).toBeInTheDocument();
    expect(screen.getByText('Miami')).toBeInTheDocument();
    expect(screen.getByText('London')).toBeInTheDocument();

    fireEvent.click(screen.getByText('RFQ-2026-001'));
    expect(handleClick).toHaveBeenCalledWith(mockRfqs[0]);
  });
});

