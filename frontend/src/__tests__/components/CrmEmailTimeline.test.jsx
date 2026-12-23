import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import CrmEmailTimeline from '../../components/common/CrmEmailTimeline';
import communicationsService from '../../services/communicationsService';

vi.mock('../../services/communicationsService', () => ({
  default: {
    getThreadsForEntity: vi.fn(),
    associateLead: vi.fn(),
    associateCustomer: vi.fn(),
    associateRFQ: vi.fn(),
    removeAssociation: vi.fn(),
  },
}));

describe('CrmEmailTimeline Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderComponent = (props = {}) => {
    return render(
      <BrowserRouter>
        <CrmEmailTimeline
          entityType="CUSTOMER"
          entityId={101}
          entityTitle="Acme Global Logistics"
          {...props}
        />
      </BrowserRouter>
    );
  };

  it('renders loading state then displays linked threads', async () => {
    communicationsService.getThreadsForEntity.mockResolvedValue([
      {
        id: 1,
        subject: 'Rate Inquiry: Shanghai to Rotterdam',
        snippet: 'Please provide spot rates for 2x40HC.',
        message_count: 3,
        unread_count: 1,
        has_attachments: true,
        is_restricted: false,
        created_at: '2026-11-13T10:00:00Z',
      },
    ]);

    renderComponent();

    expect(screen.getByText('Loading linked correspondence...')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Rate Inquiry: Shanghai to Rotterdam')).toBeInTheDocument();
    });

    expect(screen.getByText('Please provide spot rates for 2x40HC.')).toBeInTheDocument();
    expect(screen.getByText('1 thread')).toBeInTheDocument();
  });

  it('renders empty state when no threads are associated', async () => {
    communicationsService.getThreadsForEntity.mockResolvedValue([]);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId('crm-email-empty-state')).toBeInTheDocument();
    });

    expect(screen.getByText('No email conversations linked')).toBeInTheDocument();
    expect(screen.getByText('Link Conversation')).toBeInTheDocument();
  });

  it('displays private mailbox privacy badge when thread is restricted', async () => {
    communicationsService.getThreadsForEntity.mockResolvedValue([
      {
        id: 2,
        subject: 'Restricted Executive Correspondence',
        snippet: '[Private Mailbox — Access Restricted]',
        message_count: 1,
        is_restricted: true,
        created_at: '2026-11-13T12:00:00Z',
      },
    ]);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId('crm-email-privacy-badge')).toBeInTheDocument();
    });

    expect(screen.getByText('Private Mailbox — Access Restricted')).toBeInTheDocument();
    expect(screen.getByText('[Private Mailbox — Access Restricted]')).toBeInTheDocument();
  });

  it('allows unlinking a thread with confirmation', async () => {
    communicationsService.getThreadsForEntity.mockResolvedValue([
      {
        id: 5,
        subject: 'Thread to Unlink',
        snippet: 'Sample snippet text.',
      },
    ]);
    communicationsService.removeAssociation.mockResolvedValue({ success: true });
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Thread to Unlink')).toBeInTheDocument();
    });

    const unlinkBtn = screen.getByLabelText('Unlink conversation');
    fireEvent.click(unlinkBtn);

    await waitFor(() => {
      expect(communicationsService.removeAssociation).toHaveBeenCalledWith(5, 'CUSTOMER', 101);
    });
  });
});

