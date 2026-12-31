import { render as rtlRender, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// The reader links to RFQs and leads inside the app, so it needs a router.
const render = (ui) => rtlRender(ui, { wrapper: MemoryRouter });
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MessageReaderColumn from '../../../pages/dashboard/Communications/components/MessageReaderColumn';

const { mockServiceObj } = vi.hoisted(() => {
  const mockGetChanges = vi.fn();
  const mockApprove = vi.fn();
  const mockReject = vi.fn();
  const mockGetInsights = vi.fn().mockResolvedValue([]);

  return {
    mockServiceObj: {
      getThreadInsights: mockGetInsights,
      getThreadShipmentChanges: mockGetChanges,
      approveShipmentChange: mockApprove,
      rejectShipmentChange: mockReject,
      getSuggestedAssociations: vi.fn(),
      searchCRMEntities: vi.fn(),
      associateLead: vi.fn(),
      associateCustomer: vi.fn(),
      associateRFQ: vi.fn(),
    },
  };
});

vi.mock('../../../services/communicationsService', () => ({
  default: mockServiceObj,
  communicationsService: mockServiceObj,
}));

describe('EmailThreadCrm & Shipment Changes Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const dummyThreadDetail = {
    thread: {
      id: 101,
      account_id: 1,
      subject: 'Urgent: Booking Update for RFQ-2026-0042',
      has_rfq: true,
      last_message_at: '2026-11-13T14:00:00Z',
    },
    messages: [
      {
        id: 501,
        sender_name: 'David Shipper',
        sender_email: 'david@apexlogistics.com',
        subject: 'Urgent: Booking Update for RFQ-2026-0042',
        body_text: 'Hello, we need 3 containers instead of 2 for this shipment.',
        body_snippet: 'We now need 3 containers instead of 2 for this shipment.',
        received_at: '2026-11-13T14:00:00Z',
      },
    ],
    rfq_associations: [
      { id: 1, thread_id: 101, rfq_id: 42, association_type: 'AUTOMATIC_MATCH' },
    ],
  };

  it('renders shipment parameter change alert banner on RFQ-linked thread', async () => {
    mockServiceObj.getThreadShipmentChanges.mockResolvedValue([
      {
        id: 201,
        field_name: 'container_count',
        previous_value: '2',
        new_value: '3',
        confidence: 0.95,
        status: 'PENDING_APPROVAL',
      },
    ]);

    render(
      <MessageReaderColumn
        threadDetail={dummyThreadDetail}
        isLoading={false}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('shipment-changes-alert')).toBeInTheDocument();
    });

    expect(screen.getByText(/Shipment Parameter Changes Detected/i)).toBeInTheDocument();
    expect(screen.getByTestId('review-shipment-changes-btn')).toBeInTheDocument();
  });

  it('opens review modal and displays field-level diff table', async () => {
    mockServiceObj.getThreadShipmentChanges.mockResolvedValue([
      {
        id: 201,
        field_name: 'container_count',
        previous_value: '2',
        new_value: '3',
        confidence: 0.95,
        source_snippet: 'We now need 3 containers instead of 2 for this shipment.',
        status: 'PENDING_APPROVAL',
      },
    ]);

    render(
      <MessageReaderColumn
        threadDetail={dummyThreadDetail}
        isLoading={false}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('review-shipment-changes-btn')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('review-shipment-changes-btn'));

    expect(screen.getByTestId('shipment-changes-modal')).toBeInTheDocument();
    expect(screen.getByText('Review Shipment Parameter Diffs')).toBeInTheDocument();
    expect(screen.getByText('container_count')).toBeInTheDocument();
    expect(screen.getByTestId('approve-change-201')).toBeInTheDocument();
    expect(screen.getByTestId('reject-change-201')).toBeInTheDocument();
  });

  it('approves a shipment change and updates status pill without silent auto-apply', async () => {
    mockServiceObj.getThreadShipmentChanges.mockResolvedValue([
      {
        id: 201,
        field_name: 'container_count',
        previous_value: '2',
        new_value: '3',
        confidence: 0.95,
        status: 'PENDING_APPROVAL',
      },
    ]);
    mockServiceObj.approveShipmentChange.mockResolvedValue({ id: 201, status: 'APPROVED' });

    render(
      <MessageReaderColumn
        threadDetail={dummyThreadDetail}
        isLoading={false}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('review-shipment-changes-btn')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('review-shipment-changes-btn'));
    fireEvent.click(screen.getByTestId('approve-change-201'));

    await waitFor(() => {
      expect(mockServiceObj.approveShipmentChange).toHaveBeenCalledWith(201);
    });

    await waitFor(() => {
      expect(screen.getByTestId('change-status-201')).toHaveTextContent('Approved & Applied');
    });
  });

  it('rejects a shipment change and keeps current RFQ values intact', async () => {
    mockServiceObj.getThreadShipmentChanges.mockResolvedValue([
      {
        id: 202,
        field_name: 'destination',
        previous_value: 'Jebel Ali (AEJEA)',
        new_value: 'Rotterdam (NLRTM)',
        confidence: 0.90,
        status: 'PENDING_APPROVAL',
      },
    ]);
    mockServiceObj.rejectShipmentChange.mockResolvedValue({ id: 202, status: 'REJECTED' });

    render(
      <MessageReaderColumn
        threadDetail={dummyThreadDetail}
        isLoading={false}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('review-shipment-changes-btn')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('review-shipment-changes-btn'));
    fireEvent.click(screen.getByTestId('reject-change-202'));

    await waitFor(() => {
      expect(mockServiceObj.rejectShipmentChange).toHaveBeenCalledWith(202);
    });

    await waitFor(() => {
      expect(screen.getByTestId('change-status-202')).toHaveTextContent('Rejected');
    });
  });
});
