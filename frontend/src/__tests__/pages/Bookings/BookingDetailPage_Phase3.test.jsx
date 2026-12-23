import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import BookingDetailPage from '../../../pages/dashboard/Bookings/BookingDetailPage';
import bookingService from '../../../services/bookingService';

vi.mock('../../../services/bookingService', () => ({
  default: {
    getBookingDetail: vi.fn(),
    bookWithCarrier: vi.fn(),
    syncCarrierBooking: vi.fn(),
    resolveUnknownSubmission: vi.fn(),
    updateBookingStatus: vi.fn(),
    createShipment: vi.fn(),
    getCarrierDocuments: vi.fn().mockResolvedValue({ data: [] }),
  },
}));

vi.mock('../../../pages/dashboard/Bookings/CarrierDocumentsCard', () => ({
  default: () => <div data-testid="carrier-documents-card">Documents</div>,
}));

describe('BookingDetailPage Phase 3 Frontend Alignment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderWithBooking = (bookingData) => {
    bookingService.getBookingDetail.mockResolvedValueOnce({
      data: {
        booking: {
          id: 7001,
          booking_number: 'BKG-18133-7001',
          rfq_id: 12001,
          carrier_name: 'MSC Mediterranean Shipping',
          carrier_scac: 'MSCU',
          status: 'PENDING_CONFIRMATION',
          origin_port: 'INNSA',
          destination_port: 'NLRTM',
          ...bookingData,
        },
        source_rfq: {
          id: 12001,
          customer_name: 'Test Shipper LLC',
        },
        commercial_quote: {
          buy_price: 3500,
          sell_price: 4200,
          margin_amount: 700,
          margin_percent: 20.0,
          currency: 'USD',
        },
        linked_shipment: null,
        activities: [],
      },
    });

    return render(
      <MemoryRouter initialEntries={['/dashboard/bookings/7001']}>
        <Routes>
          <Route path="/dashboard/bookings/:bookingId" element={<BookingDetailPage />} />
        </Routes>
      </MemoryRouter>
    );
  };

  it('Test 19: Pending state and carrier request reference are displayed correctly', async () => {
    renderWithBooking({
      status: 'PENDING_CONFIRMATION',
      carrier_booking_request_reference: 'c0f994a5-1234-5678-90ab-cdef12345678',
      carrier_booking_reference: null,
      carrier_booking_status: 'AWAITING_CARRIER_INTAKE',
    });

    await waitFor(() => {
      const elements = screen.getAllByText(/c0f994a5-1234-5678-90ab-cdef12345678/i);
      expect(elements.length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.getAllByText(/Awaiting Carrier Intake/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Carrier EDI Allotment/i)).not.toBeInTheDocument();
  });

  it('Test 20: Confirmed reference is displayed separately from request reference', async () => {
    renderWithBooking({
      status: 'CONFIRMED',
      carrier_booking_request_reference: 'req-ref-msc-123',
      carrier_booking_reference: 'MSC-CONFIRMED-9988',
      carrier_booking_status: 'CONFIRMED',
    });

    await waitFor(() => {
      expect(screen.getAllByText('MSC-CONFIRMED-9988').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('req-ref-msc-123').length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.getByText('Confirmed Booking Reference')).toBeInTheDocument();
    expect(screen.getByText('Carrier Request Reference (Intake)')).toBeInTheDocument();
  });

  it('Test 21: Empty carrier status does not display CONFIRMED', async () => {
    renderWithBooking({
      status: 'DRAFT',
      carrier_booking_request_reference: null,
      carrier_booking_reference: null,
      carrier_booking_status: null,
    });

    await waitFor(() => {
      expect(screen.getAllByText('BKG-18133-7001').length).toBeGreaterThanOrEqual(1);
    });

    // The hero should indicate Not Submitted, and should NOT claim CONFIRMED
    expect(screen.getByText(/Carrier Direct DCSA API Ready \(Not Submitted\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/Carrier Status: CONFIRMED/i)).not.toBeInTheDocument();
  });

  it('Test 22: Submission button is guarded appropriately and SUBMISSION_UNKNOWN requires resolution', async () => {
    // When booking is pending intake, submission button must not be visible
    const { unmount } = renderWithBooking({
      status: 'PENDING_CONFIRMATION',
      carrier_booking_request_reference: 'req-123',
      carrier_booking_status: 'AWAITING_CARRIER_INTAKE',
    });

    await waitFor(() => {
      expect(screen.getAllByText('BKG-18133-7001').length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.queryByRole('button', { name: /Book with Carrier \(Direct API\)/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sync Carrier Booking/i })).toBeInTheDocument();

    unmount();

    // When status is SUBMISSION_UNKNOWN, blind re-booking is forbidden and operational resolution is required
    renderWithBooking({
      status: 'REQUESTED',
      carrier_booking_status: 'SUBMISSION_UNKNOWN',
    });

    await waitFor(() => {
      expect(screen.getAllByText(/Submission Outcome Unknown \(Carrier Verification Required\)/i).length).toBeGreaterThan(0);
    });

    expect(screen.getByText(/Submission outcome unknown\. MSC may have received this booking, but LogisticsHQ did not receive the response/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Book with Carrier \(Direct API\)/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Resolve Submission/i }).length).toBeGreaterThanOrEqual(1);
  });
});
