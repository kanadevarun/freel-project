import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import EmailWorkspacePage from '../../../pages/dashboard/Communications/EmailWorkspacePage';
import { communicationsService } from '../../../services/communicationsService';

vi.mock('../../../services/communicationsService', () => ({
  communicationsService: {
    getAccounts: vi.fn(),
    getFolders: vi.fn(),
    getThreads: vi.fn(),
    getThreadDetail: vi.fn(),
    associateLead: vi.fn(),
    associateCustomer: vi.fn(),
    archiveThread: vi.fn(),
    starThread: vi.fn(),
    markMessageRead: vi.fn(),
    triggerSync: vi.fn(),
    createDraft: vi.fn(),
    sendEmail: vi.fn(),
    downloadAttachment: vi.fn(),
  },
}));

// Sample emails are shown in demo mode only; each test chooses the mode.
let demoMode = true;
vi.mock('../../../services/demoInterceptor', () => ({ isDemoSession: () => demoMode }));

function renderWithRouter(ui) {
  return render(<BrowserRouter>{ui}</BrowserRouter>);
}

describe('EmailWorkspacePage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    demoMode = true;
  });

  it('with a real account and no mailbox, asks to connect one instead of showing sample emails', async () => {
    demoMode = false;
    communicationsService.getAccounts.mockResolvedValueOnce([]);
    renderWithRouter(<EmailWorkspacePage />);
    await waitFor(() => expect(screen.getByTestId('email-no-mailbox')).toBeInTheDocument());
    expect(screen.getByRole('link', { name: /Connect a mailbox/i })).toHaveAttribute('href', '/dashboard/communications/accounts');
    expect(screen.queryByText(/Air freight quote: 2 pallets Mumbai to Dubai/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sample emails:/i)).not.toBeInTheDocument();
  });

  it('with a real account, a failed load shows an error, not sample emails', async () => {
    demoMode = false;
    communicationsService.getAccounts.mockRejectedValueOnce(new Error('boom'));
    renderWithRouter(<EmailWorkspacePage />);
    await waitFor(() => expect(screen.getByTestId('email-load-error')).toHaveTextContent('Could not load your mailboxes'));
    expect(screen.queryByText(/MSC ULYSSES/i)).not.toBeInTheDocument();
  });

  it('an empty real folder stays empty', async () => {
    demoMode = false;
    communicationsService.getAccounts.mockResolvedValueOnce([{ id: 701, email_address: 'ops@x.com', display_name: 'Ops', status: 'CONNECTED' }]);
    communicationsService.getFolders.mockResolvedValueOnce([{ id: 801, account_id: 701, display_name: 'Inbox', folder_type: 'INBOX' }]);
    communicationsService.getThreads.mockResolvedValueOnce([]);
    renderWithRouter(<EmailWorkspacePage />);
    await waitFor(() => expect(communicationsService.getThreads).toHaveBeenCalled());
    expect(screen.queryByText(/MSC ULYSSES/i)).not.toBeInTheDocument();
  });

  it('renders 3-column workspace with development fixtures fallback', async () => {
    // When no accounts returned, falls back to dev fixture
    communicationsService.getAccounts.mockResolvedValueOnce([]);

    renderWithRouter(<EmailWorkspacePage />);

    // Wait for async state to settle and populate folders and threads
    await waitFor(() => {
      expect(screen.getByText('Sent Items')).toBeInTheDocument();
    });

    expect(screen.getByText(/Sample emails:/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Logistics Operations Desk/i)[0]).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /new message/i })).toBeInTheDocument();

    // Check middle column search & threads
    expect(screen.getByPlaceholderText(/search emails, cargo, shippers/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText(/Air freight quote: 2 pallets Mumbai to Dubai/i)[0]).toBeInTheDocument();
    });

    // Check the message reader and its LogisticsHQ step panel (wait for async thread detail load)
    await waitFor(() => {
      expect(screen.getByTestId('email-flow-panel')).toBeInTheDocument();
    });
    expect(screen.getAllByText(/Apex Global Logistics Corp/i)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/Priya Shah/i)[0]).toBeInTheDocument();
    expect(screen.getByText(/Packing_List_Apex_BOM_DXB.pdf/i)).toBeInTheDocument();
  });

  it('filters conversation list when searching', async () => {
    communicationsService.getAccounts.mockResolvedValueOnce([]);

    renderWithRouter(<EmailWorkspacePage />);

    await waitFor(() => {
      expect(screen.getAllByText(/Air freight quote: 2 pallets Mumbai to Dubai/i)[0]).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText(/search emails, cargo, shippers/i);
    fireEvent.change(searchInput, { target: { value: 'NonExistentCargoQuery123' } });

    expect(screen.getByText(/no conversations found/i)).toBeInTheDocument();

    // Clear search
    const clearBtn = screen.getByRole('button', { name: /clear search/i });
    fireEvent.click(clearBtn);

    expect(screen.getAllByText(/Air freight quote: 2 pallets Mumbai to Dubai/i)[0]).toBeInTheDocument();
  });

  it('opens compose modal when clicking New Message', async () => {
    communicationsService.getAccounts.mockResolvedValueOnce([]);

    renderWithRouter(<EmailWorkspacePage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /new message/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /new message/i }));

    expect(screen.getByText('New Freight Correspondence')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /send email/i })).toBeInTheDocument();

    const discardBtn = screen.getByRole('button', { name: /discard/i });
    fireEvent.click(discardBtn);
    expect(screen.queryByText('New Freight Correspondence')).not.toBeInTheDocument();
  });

  it('loads real connected accounts, folders, and threads from API', async () => {
    const mockAccounts = [
      {
        id: 701,
        org_id: 100,
        provider: 'OUTLOOK',
        email_address: 'export@logistics.com',
        display_name: 'Export Desk',
        access_level: 'SHARED_TEAM',
        status: 'CONNECTED',
      },
    ];
    const mockFolders = [
      { id: 801, account_id: 701, display_name: 'Inbox', folder_type: 'INBOX', unread_item_count: 5 },
      { id: 802, account_id: 701, display_name: 'Custom Clearance', folder_type: 'CUSTOM', unread_item_count: 2 },
    ];
    const mockThreads = [
      {
        id: 901,
        account_id: 701,
        subject: 'Customs release container TCLU829104',
        snippet: 'Container discharged and released from terminal',
        unread_count: 1,
        has_attachments: false,
        is_archived: false,
        is_starred: false,
        sender_name: 'Port Terminal Ops',
        sender_email: 'terminal@port.com',
      },
    ];
    const mockDetail = {
      thread: mockThreads[0],
      messages: [
        {
          id: 1001,
          sender_name: 'Port Terminal Ops',
          sender_email: 'terminal@port.com',
          subject: 'Customs release container TCLU829104',
          body_text: 'Container discharged and released from terminal.',
          body_html: '<p>Container discharged and released from terminal.</p>',
          received_at: new Date().toISOString(),
        },
      ],
      lead_associations: [],
      customer_associations: [],
    };

    communicationsService.getAccounts.mockResolvedValueOnce(mockAccounts);
    communicationsService.getFolders.mockResolvedValueOnce(mockFolders);
    communicationsService.getThreads.mockResolvedValueOnce(mockThreads);
    communicationsService.getThreadDetail.mockResolvedValueOnce(mockDetail);

    renderWithRouter(<EmailWorkspacePage />);

    await waitFor(() => {
      expect(screen.getByText('Export Desk (export@logistics.com)')).toBeInTheDocument();
      expect(screen.getByText('Custom Clearance')).toBeInTheDocument();
      expect(screen.getByText('Customs release container TCLU829104')).toBeInTheDocument();
    });

    // Check reader rendered
    await waitFor(() => {
      expect(screen.getAllByText('Port Terminal Ops')[0]).toBeInTheDocument();
    });
  });

  it('triggers star and archive actions on the selected thread', async () => {
    communicationsService.getAccounts.mockResolvedValueOnce([]);
    communicationsService.starThread.mockResolvedValueOnce({ success: true });
    communicationsService.archiveThread.mockResolvedValueOnce({ success: true });

    renderWithRouter(<EmailWorkspacePage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /star conversation/i })).toBeInTheDocument();
    });

    const starBtn = screen.getByRole('button', { name: /star conversation/i });
    fireEvent.click(starBtn);

    const archiveBtn = screen.getByRole('button', { name: /archive conversation/i });
    fireEvent.click(archiveBtn);
  });

  it('toggles Plain Text and Formatted HTML view in message reader', async () => {
    communicationsService.getAccounts.mockResolvedValueOnce([]);

    renderWithRouter(<EmailWorkspacePage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /plain text/i })).toBeInTheDocument();
    });

    const toggleBtn = screen.getByRole('button', { name: /plain text/i });
    fireEvent.click(toggleBtn);

    // After clicking, it should offer to switch back to Formatted HTML
    expect(screen.getByRole('button', { name: /formatted html/i })).toBeInTheDocument();
  });

  it('handles multi-message accordion expand all and collapse all', async () => {
    communicationsService.getAccounts.mockResolvedValueOnce([]);

    renderWithRouter(<EmailWorkspacePage />);

    await waitFor(() => {
      expect(screen.getByText(/3 messages in this thread/i)).toBeInTheDocument();
    });

    // Click "Expand all"
    const expandAllBtn = screen.getByText('Expand all');
    fireEvent.click(expandAllBtn);

    // Click "Collapse all"
    const collapseAllBtn = screen.getByText('Collapse all');
    fireEvent.click(collapseAllBtn);
  });

  it('downloads a real attachment from its own mailbox', async () => {
    demoMode = false;
    const account = { id: 701, org_id: 100, provider: 'GMAIL', email_address: 'ops@ff.example.com', display_name: 'Ops', status: 'CONNECTED' };
    const thread = { id: 901, account_id: 701, subject: 'Packing list', unread_count: 0, has_attachments: true, sender_name: 'Shipper', sender_email: 'shipper@example.com' };
    communicationsService.getAccounts.mockResolvedValueOnce([account]);
    communicationsService.getFolders.mockResolvedValueOnce([{ id: 801, account_id: 701, display_name: 'Inbox', folder_type: 'INBOX' }]);
    communicationsService.getThreads.mockResolvedValueOnce([thread]);
    communicationsService.getThreadDetail.mockResolvedValueOnce({
      thread,
      messages: [{ id: 1001, sender_name: 'Shipper', sender_email: 'shipper@example.com', subject: 'Packing list', body_text: 'Attached.', received_at: new Date().toISOString(),
        attachments: [{ id: 55, message_id: 1001, file_name: 'PL.pdf', content_type: 'application/pdf', size_bytes: 100 }] }],
      lead_associations: [], customer_associations: [],
    });
    communicationsService.downloadAttachment.mockResolvedValueOnce(new Blob(['%PDF'], { type: 'application/pdf' }));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    renderWithRouter(<EmailWorkspacePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download PL.pdf' }));

    await waitFor(() => expect(communicationsService.downloadAttachment).toHaveBeenCalledWith(701, 55));
    await waitFor(() => expect(click).toHaveBeenCalled());
    click.mockRestore();
  });
});
