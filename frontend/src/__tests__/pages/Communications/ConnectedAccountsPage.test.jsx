import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import ConnectedAccountsPage from '../../../pages/dashboard/Communications/ConnectedAccountsPage';
import { communicationsService } from '../../../services/communicationsService';

vi.mock('../../../services/communicationsService', () => ({
  communicationsService: {
    getAccounts: vi.fn(),
    disconnectAccount: vi.fn(),
    getOAuthStatus: vi.fn(),
    initiateOAuth: vi.fn(),
  },
}));

function renderWithRouter(ui) {
  return render(<BrowserRouter>{ui}</BrowserRouter>);
}

describe('ConnectedAccountsPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    communicationsService.getOAuthStatus.mockResolvedValue({ configured: false, provider: 'OUTLOOK' });
  });

  it('renders loading state initially and then empty state if no accounts', async () => {
    communicationsService.getAccounts.mockResolvedValueOnce([]);

    renderWithRouter(<ConnectedAccountsPage />);

    expect(screen.getByText(/loading connected email accounts/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/no email accounts connected/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/Enterprise Security & Multi-Tenant Privacy/i)).toBeInTheDocument();
  });

  it('displays configuration notice when Microsoft OAuth is not configured on server', async () => {
    communicationsService.getAccounts.mockResolvedValueOnce([]);
    communicationsService.getOAuthStatus.mockResolvedValueOnce({ configured: false, provider: 'OUTLOOK' });

    renderWithRouter(<ConnectedAccountsPage />);

    await waitFor(() => {
      expect(screen.getByText(/Microsoft Entra ID Integration Pending Server Setup/i)).toBeInTheDocument();
    });
  });

  it('renders account cards when accounts are returned', async () => {
    const mockAccounts = [
      {
        id: 1,
        provider: 'OUTLOOK',
        email_address: 'ops.freel@outlook.com',
        display_name: 'Freight Operations',
        access_level: 'SHARED_TEAM',
        allowed_roles: ['OPERATIONS', 'PRICING'],
        status: 'CONNECTED',
        is_primary: true,
        last_synced_at: new Date().toISOString(),
      },
    ];
    communicationsService.getAccounts.mockResolvedValueOnce(mockAccounts);

    renderWithRouter(<ConnectedAccountsPage />);

    await waitFor(() => {
      expect(screen.getByText('Freight Operations')).toBeInTheDocument();
      expect(screen.getByText('ops.freel@outlook.com')).toBeInTheDocument();
      expect(screen.getByText('Shared Team')).toBeInTheDocument();
      expect(screen.getByText('Connected')).toBeInTheDocument();
      expect(screen.getByText('OPERATIONS')).toBeInTheDocument();
    });
  });

  it('opens and closes Connect Outlook modal with OAuth delegated permissions specs', async () => {
    communicationsService.getAccounts.mockResolvedValueOnce([]);

    renderWithRouter(<ConnectedAccountsPage />);

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /connect outlook/i })[0]).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole('button', { name: /connect outlook/i })[0]);

    expect(screen.getByRole('heading', { name: /connect microsoft outlook/i, level: 2 })).toBeInTheDocument();
    expect(screen.getByText(/OAuth 2.0 Delegated Permissions/i)).toBeInTheDocument();
    expect(screen.getByText(/login.microsoftonline.com\/common/i)).toBeInTheDocument();

    // Close button
    fireEvent.click(screen.getByRole('button', { name: /close modal/i }));
    expect(screen.queryByText(/OAuth 2.0 Delegated Permissions/i)).not.toBeInTheDocument();
  });

  it('enables Launch Microsoft Authorization button when server is configured', async () => {
    communicationsService.getAccounts.mockResolvedValueOnce([]);
    communicationsService.getOAuthStatus.mockResolvedValueOnce({ configured: true, provider: 'OUTLOOK' });
    communicationsService.initiateOAuth.mockResolvedValueOnce({ auth_url: 'https://login.microsoftonline.com/authorize' });

    renderWithRouter(<ConnectedAccountsPage />);

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /connect outlook/i })[0]).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole('button', { name: /connect outlook/i })[0]);

    const launchBtn = screen.getByRole('button', { name: /launch microsoft authorization/i });
    expect(launchBtn).toBeEnabled();

    fireEvent.click(launchBtn);
    expect(communicationsService.initiateOAuth).toHaveBeenCalledWith('microsoft', { accessLevel: 'PRIVATE' });
  });

  it('opens disconnect confirmation and executes disconnect', async () => {
    const mockAccounts = [
      {
        id: 42,
        provider: 'OUTLOOK',
        email_address: 'disconnect.me@outlook.com',
        access_level: 'PRIVATE',
        status: 'CONNECTED',
      },
    ];
    communicationsService.getAccounts.mockResolvedValueOnce(mockAccounts);
    communicationsService.disconnectAccount.mockResolvedValueOnce({ success: true });
    communicationsService.getAccounts.mockResolvedValueOnce([]);

    renderWithRouter(<ConnectedAccountsPage />);

    await waitFor(() => {
      expect(screen.getAllByText('disconnect.me@outlook.com')[0]).toBeInTheDocument();
    });

    const disconnectBtn = screen.getByRole('button', { name: /disconnect/i });
    fireEvent.click(disconnectBtn);

    expect(screen.getByRole('heading', { name: /disconnect mailbox/i })).toBeInTheDocument();
    expect(screen.getByText(/purge/i)).toBeInTheDocument();

    const confirmBtn = screen.getByRole('button', { name: /yes, disconnect/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(communicationsService.disconnectAccount).toHaveBeenCalledWith(42);
    });
  });
});
