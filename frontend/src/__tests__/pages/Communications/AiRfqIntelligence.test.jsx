import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AiRfqInsightsCard from '../../../pages/dashboard/Communications/components/AiRfqInsightsCard';
import ReviewAndCreateRfqModal from '../../../pages/dashboard/Communications/components/ReviewAndCreateRfqModal';
import { communicationsService } from '../../../services/communicationsService';

vi.mock('../../../services/communicationsService', () => ({
  communicationsService: {
    generateClarification: vi.fn(),
    createRfqFromInsight: vi.fn(),
    searchCRMEntities: vi.fn(),
  },
  default: {
    generateClarification: vi.fn(),
    createRfqFromInsight: vi.fn(),
    searchCRMEntities: vi.fn(),
  },
}));

describe('AI RFQ Intelligence & Review Modal (Task 10)', () => {
  const sampleInsight = {
    id: 101,
    org_id: 1001,
    message_id: 2001,
    thread_id: 50,
    is_logistics_related: true,
    intent: 'RFQ_REQUEST',
    confidence: 0.94,
    extracted_entities: JSON.stringify({
      origin: 'Shanghai',
      destination: 'Rotterdam',
      container_type: '40HC',
      container_count: 2,
      incoterms: 'FOB',
      weight_kg: 18000,
      volume_cbm: 55,
      cargo_description: '2x 40HC General Freight',
      cargo_ready_date: '2026-12-01',
    }),
    missing_fields: JSON.stringify(['Commodity / Cargo Description']),
    ambiguous_fields: JSON.stringify([]),
    source_evidence: JSON.stringify(['Port Shanghai detected', 'Weight 18000kg matched']),
    suggested_clarification_draft: 'Dear Customer, could you provide commodity details?',
    review_status: 'PENDING',
  };

  const sampleThread = {
    id: 50,
    subject: 'Urgent Freight Quote: Shanghai to Rotterdam 2x40HC',
    sender_name: 'Apex Shipping Corp',
    sender_email: 'pricing@apex.com',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders AiRfqInsightsCard with extracted parameters and missing field alerts', () => {
    const handleClarify = vi.fn();
    const handleReview = vi.fn();

    render(
      <AiRfqInsightsCard
        insight={sampleInsight}
        thread={sampleThread}
        onOpenClarificationModal={handleClarify}
        onOpenReviewModal={handleReview}
        onRefreshTriage={vi.fn()}
      />
    );

    expect(screen.getByText(/LogisticsHQ RFQ Intelligence/i)).toBeInTheDocument();
    expect(screen.getByText(/Freight Quote Request \(94%\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Shanghai → Rotterdam/i)).toBeInTheDocument();
    expect(screen.getByText(/2x 40HC/i)).toBeInTheDocument();
    expect(screen.getByText(/FOB/i)).toBeInTheDocument();
    expect(screen.getByText(/18,000 kg/i)).toBeInTheDocument();
    expect(screen.getByText(/Missing Commercial Parameters/i)).toBeInTheDocument();

    // Buttons
    fireEvent.click(screen.getByRole('button', { name: /ask clarification/i }));
    expect(handleClarify).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /review & create rfq/i }));
    expect(handleReview).toHaveBeenCalledTimes(1);
  });

  it('handles ReviewAndCreateRfqModal form submission and RFQ creation', async () => {
    communicationsService.searchCRMEntities.mockResolvedValueOnce([
      { id: 12, name: 'Apex Shipping Corp', company_name: 'Apex Corp', email: 'pricing@apex.com' }
    ]);
    communicationsService.createRfqFromInsight.mockResolvedValueOnce({
      rfq_id: 888,
      rfq_number: 'RFQ-20261113-888',
    });

    const handleCreated = vi.fn();
    const handleClose = vi.fn();

    render(
      <ReviewAndCreateRfqModal
        isOpen={true}
        onClose={handleClose}
        insight={sampleInsight}
        thread={sampleThread}
        onRfqCreated={handleCreated}
      />
    );

    expect(screen.getByRole('heading', { name: /Check the details, then create the RFQ/i })).toBeInTheDocument();

    // Wait for customer selector to be populated
    await waitFor(() => {
      expect(screen.getByText(/Apex Shipping Corp/i)).toBeInTheDocument();
    });

    // Verify prefilled extracted values
    expect(screen.getByDisplayValue('Shanghai')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Rotterdam')).toBeInTheDocument();
    expect(screen.getByDisplayValue('18000')).toBeInTheDocument();

    // Submit review form
    fireEvent.click(screen.getByRole('button', { name: /^create rfq$/i }));

    await waitFor(() => {
      expect(communicationsService.createRfqFromInsight).toHaveBeenCalledWith(101, expect.objectContaining({
        customer_id: 12,
        origin: 'Shanghai',
        destination: 'Rotterdam',
        incoterms: 'FOB',
        container_type: '40HC',
        quantity: 2,
        weight_kg: 18000,
      }));
      expect(handleCreated).toHaveBeenCalledWith(expect.objectContaining({
        rfq_id: 888,
        rfq_number: 'RFQ-20261113-888',
      }));
      expect(screen.getByText(/RFQ Successfully Created/i)).toBeInTheDocument();
      expect(screen.getByText(/RFQ-20261113-888/i)).toBeInTheDocument();
    });
  });

  it('an air request shows airports and pieces, and invents no Incoterms or container', async () => {
    render(
      <ReviewAndCreateRfqModal isOpen onClose={() => {}} thread={{ id: 7, subject: 'Rate request', sender_email: 'r@example.com' }}
        insight={{ id: 5, confidence: 0.9, missing_fields: '[]', extracted_entities: JSON.stringify({ transport_mode: 'AIR', origin: 'DEL', destination: 'FRA', weight_kg: 180, pieces: 3 }) }} />,
    );
    expect(await screen.findByText('Origin airport')).toBeInTheDocument();
    expect(screen.queryByText('Equipment')).not.toBeInTheDocument();
    expect(screen.getByText('Pieces')).toBeInTheDocument();
    expect(screen.getByDisplayValue('3')).toBeInTheDocument();
    expect(screen.getByText('Not in email')).toBeInTheDocument();
  });
});
