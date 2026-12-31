import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import RFQDocuments from '../../../pages/dashboard/RFQ/components/RFQDocuments';
import RFQShipmentHandoff from '../../../pages/dashboard/RFQ/components/RFQShipmentHandoff';

vi.mock('../../../services/rfqService', () => ({ rfqService: {} }));

// Both tabs render a spinner while their data loads; a missing icon import used to crash them here.
describe('RFQ tabs while loading', () => {
  const rfq = { id: 1, rfq_number: 'RFQ-TEST-1', transport_mode: 'AIR' };

  it('Documents tab shows its loading state', () => {
    render(<RFQDocuments rfq={rfq} documentsData={null} onMutationSuccess={vi.fn()} />);
    expect(screen.getByTestId('rfq-documents-loading')).toBeInTheDocument();
  });

  it('Shipment tab shows its loading state', () => {
    render(<MemoryRouter><RFQShipmentHandoff rfq={rfq} shipmentHandoffData={null} /></MemoryRouter>);
    expect(screen.getByTestId('rfq-shipment-loading')).toBeInTheDocument();
  });
});
