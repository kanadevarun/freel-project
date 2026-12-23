import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import BookingsPage from '../../../pages/dashboard/Bookings/BookingsPage';
import BookingDetailPage from '../../../pages/dashboard/Bookings/BookingDetailPage';
import BookingLifecycleCard, {
  formatMainStatus, formatCarrierStatus, formatAmendmentStatus, formatCancellationStatus
} from '../../../pages/dashboard/Bookings/BookingLifecycleCard';
import CarrierReferencesCard from '../../../pages/dashboard/Bookings/CarrierReferencesCard';
import AmendBookingModal from '../../../pages/dashboard/Bookings/AmendBookingModal';
import CancelBookingModal from '../../../pages/dashboard/Bookings/CancelBookingModal';
import bookingService from '../../../services/bookingService';
import { RBACContext } from '../../../context/RBACContext';

vi.mock('../../../services/bookingService', () => ({
  default: {
    getBookings: vi.fn(),
    getBookingDetail: vi.fn(),
    bookWithCarrier: vi.fn(),
    syncCarrierBooking: vi.fn(),
    amendCarrierBooking: vi.fn(),
    cancelCarrierBooking: vi.fn(),
    resolveUnknownSubmission: vi.fn(),
    updateBookingStatus: vi.fn(),
    createShipment: vi.fn(),
    getEligibleRFQs: vi.fn().mockResolvedValue([]),
    getCarrierDocuments: vi.fn().mockResolvedValue({ data: [] }),
  },
}));

vi.mock('../../../pages/dashboard/Bookings/CarrierDocumentsCard', () => ({
  default: () => <div data-testid="carrier-documents-card">Carrier Documents</div>,
}));

describe('Phase 4.4 — Complete Frontend Integration for MSC DCSA Booking Lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Helper to render with optional RBAC role
  const renderDetailWithRole = (bookingData, role = 'OPERATIONS') => {
    bookingService.getBookingDetail.mockResolvedValue({
      data: {
        booking: {
          id: 9001,
          booking_number: 'BKG-18133-9001',
          rfq_id: 12001,
          customer_name: 'Acme Commercial Logistics',
          carrier_name: 'MSC Mediterranean Shipping',
          carrier_scac: 'MSCU',
          status: 'CONFIRMED',
          origin_port: 'INNSA',
          destination_port: 'NLRTM',
          ...bookingData,
        },
        source_rfq: {
          id: 12001,
          customer_name: 'Acme Commercial Logistics',
        },
        commercial_quote: {
          buy_price: 3200,
          sell_price: 4100,
          currency: 'USD',
        },
        cargo_summary: {
          items_count: 2,
          commodity: 'Industrial Electronics',
          cargo_type: '2x40HC FCL',
        },
        linked_shipment: null,
        activity_events: [
          {
            id: 101,
            type: 'CARRIER_WEBHOOK_PROCESSED',
            title: 'Carrier Webhook Processed',
            description: 'MSC webhook event (evt-001) updated booking status to CONFIRMED',
            actor_name: 'CARRIER_WEBHOOK:MSCU',
            timestamp: new Date().toISOString(),
          },
        ],
      },
    });

    const mockRBAC = {
      hasRole: (r) => r === role,
      hasAnyRole: (roles) => roles.includes(role),
      can: () => true,
    };

    return render(
      <RBACContext.Provider value={mockRBAC}>
        <MemoryRouter initialEntries={['/dashboard/bookings/9001']}>
          <Routes>
            <Route path="/dashboard/bookings/:bookingId" element={<BookingDetailPage />} />
          </Routes>
        </MemoryRouter>
      </RBACContext.Provider>
    );
  };

  // ── 1. Status Formatters & Multi-Dimensional Taxonomy ──
  it('Test 1: Status formatters accurately represent human-friendly text and themes', () => {
    expect(formatMainStatus('CONFIRMED').label).toBe('Confirmed Space');
    expect(formatMainStatus('PENDING_CONFIRMATION').label).toBe('Pending Carrier Space');
    expect(formatMainStatus('CANCELLED').label).toBe('Booking Cancelled');

    expect(formatCarrierStatus('AWAITING_CARRIER_INTAKE').label).toBe('Awaiting Carrier Intake');
    expect(formatCarrierStatus('SUBMISSION_UNKNOWN').label).toBe('Submission Outcome Unknown');
    expect(formatCarrierStatus('CONFIRMED').label).toBe('Carrier Space Confirmed');

    expect(formatAmendmentStatus('AMENDMENT_RECEIVED').label).toBe('Amendment Intake Acknowledged');
    expect(formatAmendmentStatus('AMENDMENT_CONFIRMED').label).toBe('Amendment Confirmed');
    expect(formatAmendmentStatus('AMENDMENT_DECLINED').label).toBe('Amendment Declined');
    expect(formatAmendmentStatus('AMENDMENT_UNKNOWN').label).toBe('Amendment Outcome Uncertain');

    expect(formatCancellationStatus('CANCELLATION_RECEIVED').label).toBe('Cancellation Request Received');
    expect(formatCancellationStatus('CANCELLATION_CONFIRMED').label).toBe('Cancellation Confirmed');
    expect(formatCancellationStatus('CANCELLATION_DECLINED').label).toBe('Cancellation Declined');
  });

  // ── 2. Booking List Page Multi-Status Rendering ──
  it('Test 2: BookingsPage renders carrier references and 4 independent status dimensions', async () => {
    bookingService.getBookings.mockResolvedValueOnce({
      bookings: [
        {
          id: 9001,
          booking_number: 'BKG-18133-9001',
          customer_name: 'Acme Logistics',
          carrier_name: 'MSC Mediterranean Shipping',
          carrier_scac: 'MSCU',
          carrier_booking_reference: 'MSCU99887711',
          carrier_booking_request_reference: 'req-msc-001',
          status: 'CONFIRMED',
          carrier_booking_status: 'CONFIRMED',
          carrier_amendment_status: 'AMENDMENT_CONFIRMED',
          carrier_cancellation_status: 'CANCELLATION_DECLINED',
          origin_port: 'INNSA',
          destination_port: 'NLRTM',
          created_at: new Date().toISOString(),
        },
      ],
      kpis: {
        total_bookings: 1,
        draft: 0,
        requested: 0,
        pending_confirmation: 0,
        confirmed: 1,
        completed: 0,
        cancelled: 0,
        departing_soon: 0,
      },
      pagination: { current_page: 1, page_size: 10, total_items: 1, total_pages: 1 },
      carriers: ['MSC Mediterranean Shipping'],
    });

    render(
      <MemoryRouter>
        <BookingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('BKG-18133-9001')).toBeInTheDocument();
      expect(screen.getByText(/MSCU99887711/i)).toBeInTheDocument();
    });

    // Independent status pills rendered
    expect(screen.getAllByText('Confirmed Space').length).toBeGreaterThan(0);
    expect(screen.getByText('Amendment Confirmed')).toBeInTheDocument();
    expect(screen.getByText('Cancellation Declined')).toBeInTheDocument();
  });

  // ── 3. Booking Details 4-Dimension Lifecycle Section ──
  it('Test 3: BookingDetailPage renders all 4 independent lifecycle dimensions with distinct indicators', async () => {
    renderDetailWithRole({
      status: 'CONFIRMED',
      carrier_booking_status: 'CONFIRMED',
      carrier_amendment_status: 'AMENDMENT_RECEIVED',
      carrier_cancellation_status: 'CANCELLATION_DECLINED',
      carrier_booking_reference: 'MSCU88112233',
      carrier_booking_request_reference: 'REQ-MSC-9001',
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'BKG-18133-9001' })).toBeInTheDocument();
    });

    expect(screen.getByText('Independent Carrier Booking Lifecycle Dimensions')).toBeInTheDocument();
    expect(screen.getByTestId('dimension-main-status')).toHaveTextContent('Confirmed Space');
    expect(screen.getByTestId('dimension-carrier-status')).toHaveTextContent('Carrier Space Confirmed');
    expect(screen.getByTestId('dimension-amendment-status')).toHaveTextContent('Amendment Intake Acknowledged');
    expect(screen.getByTestId('dimension-cancellation-status')).toHaveTextContent('Cancellation Declined');
  });

  // ── 4. Carrier References Segregation Card ──
  it('Test 4: CarrierReferencesCard renders confirmed reference separately from request reference', async () => {
    const booking = {
      booking_number: 'BKG-INTERNAL-001',
      carrier_booking_reference: 'MSCU-CONFIRMED-99',
      carrier_booking_request_reference: 'REQ-INTAKE-UUID-1234',
      carrier_name: 'MSC Mediterranean Shipping',
      carrier_scac: 'MSCU',
    };

    render(<CarrierReferencesCard booking={booking} />);

    expect(screen.getByTestId('confirmed-reference-block')).toHaveTextContent('MSCU-CONFIRMED-99');
    expect(screen.getByTestId('confirmed-reference-block')).toHaveTextContent('Confirmed by Carrier');

    expect(screen.getByTestId('request-reference-block')).toHaveTextContent('REQ-INTAKE-UUID-1234');
    expect(screen.getByTestId('request-reference-block')).toHaveTextContent('DCSA Intake');

    expect(screen.getByText('BKG-INTERNAL-001')).toBeInTheDocument();
    expect(screen.getByText('Internal Workspace')).toBeInTheDocument();
  });

  // ── 5. Amend Carrier Booking Action & Modal ──
  it('Test 5: AmendBookingModal validates input, displays proposed diff, and submits PUT request', async () => {
    const booking = {
      id: 9002,
      booking_number: 'BKG-18133-9002',
      carrier_booking_reference: 'MSCU77665544',
      carrier_name: 'MSC Mediterranean Shipping',
      container_count: 2,
      cargo_summary: 'Consumer Electronics',
      etd: '2026-11-15T00:00:00Z',
    };

    bookingService.amendCarrierBooking.mockResolvedValueOnce({
      data: { message: 'Carrier booking amendment submitted successfully' },
    });

    const handleSuccess = vi.fn();
    const handleClose = vi.fn();

    render(
      <AmendBookingModal
        isOpen={true}
        onClose={handleClose}
        booking={booking}
        cargoSummary={{ items_count: 2, commodity: 'Consumer Electronics' }}
        onSuccess={handleSuccess}
      />
    );

    expect(screen.getByText('Amend Carrier Booking')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2')).toBeInTheDocument(); // initial quantity

    // Change quantity to 4
    const qtyInput = screen.getByDisplayValue('2');
    fireEvent.change(qtyInput, { target: { value: '4' } });

    // Click "Review Amendment"
    fireEvent.click(screen.getByRole('button', { name: /Review Amendment/i }));

    // Review step shows summary diff
    expect(screen.getByText(/Summary of Proposed Amendment/i)).toBeInTheDocument();
    expect(screen.getByText('4 Containers')).toBeInTheDocument();

    // Check operator confirmation checkbox
    const confirmCheckbox = screen.getByRole('checkbox');
    fireEvent.click(confirmCheckbox);

    // Submit amendment
    fireEvent.click(screen.getByRole('button', { name: /Submit Amendment \(PUT\)/i }));

    await waitFor(() => {
      expect(bookingService.amendCarrierBooking).toHaveBeenCalledWith(9002, expect.objectContaining({
        quantity: 4,
        commodity: 'Consumer Electronics',
      }));
      expect(handleSuccess).toHaveBeenCalled();
      expect(handleClose).toHaveBeenCalled();
    });
  });

  // ── 6. Cancel Carrier Booking Action & Modal ──
  it('Test 6: CancelBookingModal requires reason, confirms asynchronous intake, and submits PATCH request', async () => {
    const booking = {
      id: 9003,
      booking_number: 'BKG-18133-9003',
      carrier_booking_reference: 'MSCU55443322',
      carrier_name: 'MSC Mediterranean Shipping',
      origin_port: 'INNSA',
      destination_port: 'NLRTM',
      carrier_scac: 'MSCU',
    };

    bookingService.cancelCarrierBooking.mockResolvedValueOnce({
      data: { message: 'Carrier booking cancellation requested successfully' },
    });

    const handleSuccess = vi.fn();
    const handleClose = vi.fn();

    render(
      <CancelBookingModal
        isOpen={true}
        onClose={handleClose}
        booking={booking}
        onSuccess={handleSuccess}
      />
    );

    expect(screen.getByText('Cancel Carrier Booking')).toBeInTheDocument();
    expect(screen.getByText(/Important Lifecycle Notice:/i)).toBeInTheDocument();

    // Enter cancellation reason
    const reasonInput = screen.getByPlaceholderText(/Provide a detailed business or operational justification/i);
    fireEvent.change(reasonInput, { target: { value: 'Customer postponed project shipment' } });

    // Check confirmation checkbox
    const confirmCheckbox = screen.getByRole('checkbox');
    fireEvent.click(confirmCheckbox);

    // Submit cancellation
    fireEvent.click(screen.getByRole('button', { name: /Transmit Cancellation \(PATCH\)/i }));

    await waitFor(() => {
      expect(bookingService.cancelCarrierBooking).toHaveBeenCalledWith(9003, {
        reason: 'Customer postponed project shipment',
        carrier_scac: 'MSCU',
      });
      expect(handleSuccess).toHaveBeenCalled();
      expect(handleClose).toHaveBeenCalled();
    });
  });

  // ── 7. RBAC Protection ──
  it('Test 7: Authorized operational roles see Amend and Cancel actions, whereas unauthorized roles are restricted', async () => {
    // Operations role
    const { unmount } = renderDetailWithRole({
      status: 'CONFIRMED',
      carrier_booking_reference: 'MSCU11223344',
      carrier_booking_status: 'CONFIRMED',
    }, 'OPERATIONS');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'BKG-18133-9001' })).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /Amend Booking/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Cancel Booking/i })).toBeInTheDocument();

    unmount();

    // Read-only or unauthorized role (e.g. AUDITOR / GUEST)
    renderDetailWithRole({
      status: 'CONFIRMED',
      carrier_booking_reference: 'MSCU11223344',
      carrier_booking_status: 'CONFIRMED',
    }, 'GUEST_VIEWER');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'BKG-18133-9001' })).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /Amend Booking/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancel Booking/i })).not.toBeInTheDocument();
  });

  // ── 8. Live Carrier GET Synchronization Trigger ──
  it('Test 8: Manual Sync Carrier Booking button invokes carrier-sync endpoint and refreshes view', async () => {
    bookingService.syncCarrierBooking.mockResolvedValueOnce({
      data: { status: 'CONFIRMED', carrier_booking_status: 'CONFIRMED' },
    });

    renderDetailWithRole({
      status: 'PENDING_CONFIRMATION',
      carrier_booking_request_reference: 'REQ-MSC-SYNC',
      carrier_booking_status: 'AWAITING_CARRIER_INTAKE',
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Sync Carrier Booking/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Sync Carrier Booking/i }));

    await waitFor(() => {
      expect(bookingService.syncCarrierBooking).toHaveBeenCalledWith('9001');
      expect(bookingService.getBookingDetail).toHaveBeenCalledTimes(2); // initial load + post-sync reload
    });
  });

  // ── 9. Operational Recovery for SUBMISSION_UNKNOWN ──
  it('Test 9: SUBMISSION_UNKNOWN displays operational warning banner and guarded resolution action', async () => {
    renderDetailWithRole({
      status: 'PENDING_CONFIRMATION',
      carrier_booking_status: 'SUBMISSION_UNKNOWN',
    }, 'LOGISTICS_OPERATOR');

    await waitFor(() => {
      expect(screen.getAllByText(/Submission Outcome Unknown/i).length).toBeGreaterThan(0);
    });

    expect(screen.getAllByRole('button', { name: /Resolve Submission/i }).length).toBeGreaterThan(0);
  });
});
