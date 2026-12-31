import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render as rtlRender, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// The reader links to RFQs and leads inside the app, so it needs a router.
const render = (ui) => rtlRender(ui, { wrapper: MemoryRouter });
import MessageReaderColumn from '../../../pages/dashboard/Communications/components/MessageReaderColumn';

const { mockServiceObj } = vi.hoisted(() => {
  const mockInsights = vi.fn().mockResolvedValue([]);
  const mockChanges = vi.fn().mockResolvedValue([]);
  const mockApprove = vi.fn().mockResolvedValue({ status: 'APPROVED' });
  const mockReject = vi.fn().mockResolvedValue({ status: 'REJECTED' });
  const mockUpdateVal = vi.fn().mockResolvedValue({ success: true });
  const mockBulkApprove = vi.fn().mockResolvedValue({ approved_count: 2, approved_ids: [301, 302] });
  const mockQuoteDraft = vi.fn();
  const mockClarification = vi.fn();

  return {
    mockServiceObj: {
      getThreadInsights: mockInsights,
      getThreadShipmentChanges: mockChanges,
      approveShipmentChange: mockApprove,
      rejectShipmentChange: mockReject,
      updateShipmentChangeValue: mockUpdateVal,
      bulkApproveShipmentChanges: mockBulkApprove,
      prepareQuotationDraft: mockQuoteDraft,
      generateClarification: mockClarification,
      getSuggestedAssociations: vi.fn().mockResolvedValue([]),
    }
  };
});

vi.mock('../../../services/communicationsService', () => ({
  default: mockServiceObj,
  communicationsService: mockServiceObj,
}));

describe('Task 14 — Email RFQ Lifecycle and Quotation Automation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockThreadDetail = {
    thread: {
      id: 88,
      account_id: 1,
      subject: 'Urgent: RFQ 2x40HC Shanghai to Rotterdam',
      snippet: 'Please provide quotation for 2x40HC container cargo ready next week',
      is_starred: false,
      is_archived: false,
      unread_count: 0,
      has_rfq: true,
    },
    messages: [
      {
        id: 901,
        thread_id: 88,
        sender_name: 'John Shipper',
        sender_email: 'john@shipper.com',
        subject: 'Urgent: RFQ 2x40HC Shanghai to Rotterdam',
        body_text: 'Hello Team,\n\nPlease quote for 2x40HC from Shanghai to Rotterdam, ready Nov 25.\nIncoterms CIF.',
        received_at: '2026-11-13T10:00:00Z',
      }
    ],
    lead_associations: [],
    customer_associations: [
      { id: 1, customer_id: 501, customer_name: 'Global Trading Corp', association_type: 'MANUAL_LINK' }
    ],
    rfq_associations: [
      { id: 10, rfq_id: 77, association_type: 'MANUAL_LINK' }
    ],
  };

  it('renders Customer Quotation Response Intent banner when intent is QUOTATION_ACCEPTED', async () => {
    mockServiceObj.getThreadInsights.mockResolvedValueOnce([
      {
        id: 401,
        thread_id: 88,
        intent: 'QUOTATION_ACCEPTED',
        confidence: 0.95,
        is_logistics_related: true,
        extracted_entities: {
          origin: 'Shanghai',
          destination: 'Rotterdam',
        },
        missing_fields: [],
      }
    ]);
    mockServiceObj.getThreadShipmentChanges.mockResolvedValueOnce([]);

    render(
      <MessageReaderColumn
        threadDetail={mockThreadDetail}
        isLoading={false}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('quotation-intent-banner')).toBeInTheDocument();
    });

    expect(screen.getByText(/Customer Accepted Quotation Proposal/i)).toBeInTheDocument();
    expect(screen.getByText(/advance RFQ to Booking stage/i)).toBeInTheDocument();
    expect(screen.getByTestId('view-rfq-lifecycle-btn')).toBeInTheDocument();
  });

  it('renders Customer Price Negotiation Intent banner with guidance', async () => {
    mockServiceObj.getThreadInsights.mockResolvedValueOnce([
      {
        id: 402,
        thread_id: 88,
        intent: 'PRICE_NEGOTIATION',
        confidence: 0.92,
        is_logistics_related: true,
        extracted_entities: {},
        missing_fields: [],
      }
    ]);
    mockServiceObj.getThreadShipmentChanges.mockResolvedValueOnce([]);

    render(
      <MessageReaderColumn
        threadDetail={mockThreadDetail}
        isLoading={false}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('quotation-intent-banner')).toBeInTheDocument();
    });

    expect(screen.getByText(/Customer Requested Price Negotiation/i)).toBeInTheDocument();
  });

  it('triggers Draft Quotation Email when forwarder clicks Draft Quotation button', async () => {
    mockServiceObj.getThreadInsights.mockResolvedValueOnce([]);
    mockServiceObj.getThreadShipmentChanges.mockResolvedValueOnce([]);
    mockServiceObj.prepareQuotationDraft.mockResolvedValueOnce({
      rfq_id: 77,
      subject: 'Freight Quotation Proposal — RFQ-77 (Shanghai to Rotterdam)',
      body_text: 'Official quotation for RFQ #77: USD 2,100 total customer rate.',
      recipient_name: 'John Shipper',
      recipient_email: 'john@shipper.com',
    });

    const onReply = vi.fn();

    render(
      <MessageReaderColumn
        threadDetail={mockThreadDetail}
        isLoading={false}
        onReply={onReply}
      />
    );

    const draftBtn = screen.getByTestId('draft-quotation-email-btn');
    expect(draftBtn).toBeInTheDocument();

    fireEvent.click(draftBtn);

    await waitFor(() => {
      expect(mockServiceObj.prepareQuotationDraft).toHaveBeenCalledWith(77);
      expect(onReply).toHaveBeenCalledWith(
        mockThreadDetail.messages[0],
        expect.objectContaining({
          subject: 'Freight Quotation Proposal — RFQ-77 (Shanghai to Rotterdam)',
          to_recipients: [{ name: 'John Shipper', email: 'john@shipper.com' }]
        })
      );
    });
  });

  it('allows editing proposed shipment change value and bulk approving pending changes', async () => {
    mockServiceObj.getThreadInsights.mockResolvedValueOnce([]);
    mockServiceObj.getThreadShipmentChanges.mockResolvedValueOnce([
      {
        id: 301,
        org_id: 1,
        rfq_id: 77,
        field_name: 'container_count',
        previous_value: '2',
        new_value: '4',
        confidence: 0.95,
        status: 'PENDING_APPROVAL',
        source_snippet: 'We need 4 containers instead of 2',
      },
      {
        id: 302,
        org_id: 1,
        rfq_id: 77,
        field_name: 'incoterms',
        previous_value: 'FOB',
        new_value: 'CIF',
        confidence: 0.92,
        status: 'PENDING_APPROVAL',
        source_snippet: 'Please change terms to CIF Rotterdam',
      }
    ]);
    mockServiceObj.updateShipmentChangeValue.mockResolvedValueOnce({ success: true });
    mockServiceObj.bulkApproveShipmentChanges.mockResolvedValueOnce({ approved_count: 2, approved_ids: [301, 302] });

    render(
      <MessageReaderColumn
        threadDetail={mockThreadDetail}
        isLoading={false}
      />
    );

    // Alert banner displayed
    await waitFor(() => {
      expect(screen.getByTestId('shipment-changes-alert')).toBeInTheDocument();
    });

    // Open review modal
    const reviewBtn = screen.getByText(/Review Changes/i);
    fireEvent.click(reviewBtn);

    // Edit button for container count
    const editBtn = screen.getByTestId('edit-change-btn-301');
    fireEvent.click(editBtn);

    const editInput = screen.getByTestId('edit-change-input-301');
    expect(editInput.value).toBe('4');
    fireEvent.change(editInput, { target: { value: '3' } });

    const saveBtn = screen.getByTestId('save-change-btn-301');
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockServiceObj.updateShipmentChangeValue).toHaveBeenCalledWith(301, '3');
    });

    // Bulk approve all pending changes
    const bulkApproveBtn = screen.getByTestId('bulk-approve-changes-btn');
    expect(bulkApproveBtn).toBeInTheDocument();
    fireEvent.click(bulkApproveBtn);

    await waitFor(() => {
      expect(mockServiceObj.bulkApproveShipmentChanges).toHaveBeenCalledWith([301, 302]);
    });
  });
});
