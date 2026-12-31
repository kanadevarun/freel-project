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
    trashThread: vi.fn(),
    getLabels: vi.fn().mockResolvedValue([]),
    createLabel: vi.fn(),
    setThreadLabels: vi.fn(),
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
    localStorage.removeItem('lhq_demo_mailbox_v1');
    localStorage.removeItem('lhq_demo_labels_v1');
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
      expect(screen.getByTestId('folder-SENT')).toBeInTheDocument();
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

  it('demo: Archive, Trash and labels move conversations between folders, and the list pages', async () => {
    communicationsService.getAccounts.mockResolvedValueOnce([]);
    renderWithRouter(<EmailWorkspacePage />);
    await waitFor(() => expect(screen.getByTestId('email-flow-panel')).toBeInTheDocument());

    // Inbox has more than one page of sample emails.
    expect(screen.getByTestId('thread-pager')).toHaveTextContent('1–15 of 18');
    fireEvent.click(screen.getByTestId('pager-next'));
    expect(screen.getByTestId('thread-pager')).toHaveTextContent('16–18 of 18');
    fireEvent.click(screen.getByTestId('pager-prev'));

    // Archive the open email: it leaves the inbox and shows in Archive.
    fireEvent.click(screen.getByRole('button', { name: 'Archive conversation' }));
    await waitFor(() => expect(screen.queryByTestId('thread-card-101')).not.toBeInTheDocument());
    fireEvent.click(screen.getByTestId('folder-ARCHIVE'));
    await waitFor(() => expect(screen.getByTestId('thread-card-101')).toBeInTheDocument());

    // Trash it from there, and it shows in Trash.
    fireEvent.click(screen.getByTestId('thread-card-101'));
    await waitFor(() => expect(screen.getByTestId('reader-trash-btn')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('reader-trash-btn'));
    fireEvent.click(screen.getByTestId('folder-TRASH'));
    await waitFor(() => expect(screen.getByTestId('thread-card-101')).toBeInTheDocument());

    // Sent has the team's own emails.
    fireEvent.click(screen.getByTestId('folder-SENT'));
    await waitFor(() => expect(screen.getByText(/Quotation QT-2026-0012/)).toBeInTheDocument());

    // Label an email Urgent from the reader; the Urgent label lists it.
    fireEvent.click(screen.getByTestId('thread-card-222'));
    await waitFor(() => expect(screen.getByTestId('reader-label-btn')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('reader-label-btn'));
    fireEvent.click(screen.getByTestId('label-option-urgent'));
    expect(screen.getByTestId('reader-label-urgent')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('label-folder-urgent'));
    await waitFor(() => expect(screen.getByTestId('thread-card-222')).toBeInTheDocument());
  });

  it('a real mailbox archives and stars on the server', async () => {
    demoMode = false;
    communicationsService.getAccounts.mockResolvedValueOnce([{ id: 701, email_address: 'ops@x.com', display_name: 'Ops', status: 'CONNECTED' }]);
    communicationsService.getFolders.mockResolvedValueOnce([{ id: 801, account_id: 701, display_name: 'Inbox', folder_type: 'INBOX' }]);
    communicationsService.getThreads.mockResolvedValue([{ id: 9, account_id: 701, subject: 'Rate request', sender_email: 'a@example.com', unread_count: 0 }]);
    communicationsService.getThreadDetail.mockResolvedValue({ thread: { id: 9, account_id: 701, subject: 'Rate request' }, messages: [] });
    communicationsService.archiveThread = vi.fn().mockResolvedValue({});
    communicationsService.starThread = vi.fn().mockResolvedValue({});
    renderWithRouter(<EmailWorkspacePage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Archive conversation' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Star conversation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive conversation' }));
    await waitFor(() => expect(communicationsService.archiveThread).toHaveBeenCalledWith(701, 9, true));
    expect(communicationsService.starThread).toHaveBeenCalledWith(701, 9, true);
  });

  it('a real mailbox lists its labels, filters by them, labels and trashes on the server', async () => {
    demoMode = false;
    communicationsService.getAccounts.mockResolvedValueOnce([{ id: 701, email_address: 'ops@x.com', display_name: 'Ops', status: 'CONNECTED' }]);
    communicationsService.getFolders.mockResolvedValueOnce([{ id: 801, account_id: 701, display_name: 'Inbox', folder_type: 'INBOX' }]);
    communicationsService.getLabels.mockResolvedValue([{ id: 5, name: 'Pharma', color: '#2563eb', thread_count: 1 }]);
    communicationsService.getThreads.mockResolvedValue([{ id: 9, account_id: 701, subject: 'Rate request', sender_email: 'a@example.com', unread_count: 0, labels: [] }]);
    communicationsService.getThreadDetail.mockResolvedValue({ thread: { id: 9, account_id: 701, subject: 'Rate request', labels: [] }, messages: [] });
    communicationsService.setThreadLabels.mockResolvedValue({});
    communicationsService.trashThread.mockResolvedValue({});
    communicationsService.createLabel.mockResolvedValue({ id: 6, name: 'Urgent', color: '#dc2626' });
    renderWithRouter(<EmailWorkspacePage />);

    await waitFor(() => expect(screen.getByTestId('label-folder-5')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId('reader-label-btn')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('reader-label-btn'));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /Pharma/ }));
    await waitFor(() => expect(communicationsService.setThreadLabels).toHaveBeenCalledWith(701, 9, [5]));

    fireEvent.change(screen.getByTestId('new-label-input'), { target: { value: 'Urgent' } });
    fireEvent.click(screen.getByTestId('new-label-save'));
    await waitFor(() => expect(communicationsService.createLabel).toHaveBeenCalledWith(701, 'Urgent'));
    await waitFor(() => expect(communicationsService.setThreadLabels).toHaveBeenLastCalledWith(701, 9, [5, 6]));

    fireEvent.click(screen.getByTestId('reader-trash-btn'));
    await waitFor(() => expect(communicationsService.trashThread).toHaveBeenCalledWith(701, 9, true));

    fireEvent.click(screen.getByTestId('label-folder-5'));
    await waitFor(() => expect(communicationsService.getThreads).toHaveBeenCalledWith(701, { labelId: '5' }));
  });

  it('demo: opening an unread email marks it read', async () => {
    communicationsService.getAccounts.mockResolvedValueOnce([]);
    renderWithRouter(<EmailWorkspacePage />);
    await waitFor(() => expect(screen.getByTestId('thread-card-102')).toBeInTheDocument());
    expect(screen.getByTestId('thread-card-102')).toHaveClass('unread');
    fireEvent.click(screen.getByTestId('thread-card-102'));
    await waitFor(() => expect(screen.getByTestId('thread-card-102')).not.toHaveClass('unread'));
  });

  it('demo: a new label can be created from the reader and shows in the left bar', async () => {
    communicationsService.getAccounts.mockResolvedValueOnce([]);
    renderWithRouter(<EmailWorkspacePage />);
    await waitFor(() => expect(screen.getByTestId('reader-label-btn')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('reader-label-btn'));
    fireEvent.change(screen.getByTestId('new-label-input'), { target: { value: 'Pharma' } });
    fireEvent.click(screen.getByTestId('new-label-save'));
    await waitFor(() => expect(screen.getAllByText('Pharma').length).toBeGreaterThan(1));
    expect(screen.getByRole('menuitemcheckbox', { name: /Pharma/ })).toHaveAttribute('aria-checked', 'true');
  });
});
