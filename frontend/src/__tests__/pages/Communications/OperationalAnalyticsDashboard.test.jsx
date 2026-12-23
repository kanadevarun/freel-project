import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import OperationalAnalyticsDashboard from '../../../pages/dashboard/Communications/OperationalAnalyticsDashboard';
import { communicationsService } from '../../../services/communicationsService';

vi.mock('../../../services/communicationsService', () => ({
  communicationsService: {
    getOperationalAnalytics: vi.fn(),
    getRecentWebhookEvents: vi.fn(),
    getRecentOutboundOperations: vi.fn(),
    triggerSync: vi.fn(),
  },
}));

function renderWithRouter(ui) {
  return render(<BrowserRouter>{ui}</BrowserRouter>);
}

describe('OperationalAnalyticsDashboard Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders KPI metrics and sample entries when backend returns empty data', async () => {
    communicationsService.getOperationalAnalytics.mockResolvedValueOnce({
      total_mailboxes: 0,
      active_mailboxes: 0,
    });
    communicationsService.getRecentWebhookEvents.mockResolvedValueOnce([]);
    communicationsService.getRecentOutboundOperations.mockResolvedValueOnce([]);

    renderWithRouter(<OperationalAnalyticsDashboard />);

    await waitFor(() => {
      expect(screen.getByTestId('kpi-mailboxes')).toBeInTheDocument();
      expect(screen.getByTestId('kpi-emails')).toBeInTheDocument();
      expect(screen.getByTestId('kpi-ai-rate')).toBeInTheDocument();
      expect(screen.getByTestId('kpi-rfqs')).toBeInTheDocument();
      expect(screen.getByTestId('kpi-outbound')).toBeInTheDocument();
    });

    // Check that fallback entries are displayed
    expect(screen.getAllByText('ops.eur@freel-logistics.com').length).toBeGreaterThan(0);
    expect(screen.getByText('EVT-MS-98214')).toBeInTheDocument();
  });

  it('renders live telemetry metrics when backend returns populated data', async () => {
    communicationsService.getOperationalAnalytics.mockResolvedValueOnce({
      total_mailboxes: 3,
      active_mailboxes: 3,
      error_mailboxes: 0,
      total_emails_synchronized: 450,
      total_ai_processed: 300,
      potential_rfqs_detected: 45,
      rfqs_awaiting_review: 5,
      ai_failed_jobs: 0,
      outbound_total: 80,
      outbound_failed: 0,
    });
    communicationsService.getRecentWebhookEvents.mockResolvedValueOnce([
      {
        id: 991,
        event_id: 'EVT-LIVE-01',
        account_id: 1,
        email_address: 'live-ops@freel.com',
        provider: 'OUTLOOK',
        change_type: 'INBOUND_MESSAGE',
        status: 'PROCESSED',
        received_at: new Date().toISOString(),
      },
    ]);
    communicationsService.getRecentOutboundOperations.mockResolvedValueOnce([]);

    renderWithRouter(<OperationalAnalyticsDashboard />);

    await waitFor(() => {
      expect(screen.getByText('live-ops@freel.com')).toBeInTheDocument();
      expect(screen.getByText('EVT-LIVE-01')).toBeInTheDocument();
    });
  });

  it('switches between Webhook & Sync Events and Outbound Operations Audit tabs', async () => {
    communicationsService.getOperationalAnalytics.mockResolvedValueOnce(null);
    communicationsService.getRecentWebhookEvents.mockResolvedValueOnce([]);
    communicationsService.getRecentOutboundOperations.mockResolvedValueOnce([]);

    renderWithRouter(<OperationalAnalyticsDashboard />);

    await waitFor(() => {
      expect(screen.getByTestId('tab-sync-events')).toBeInTheDocument();
      expect(screen.getByTestId('tab-outbound-ops')).toBeInTheDocument();
    });

    // Initial tab is SYNC
    expect(screen.getByTestId('webhook-events-table')).toBeInTheDocument();

    // Click Outbound tab
    fireEvent.click(screen.getByTestId('tab-outbound-ops'));

    await waitFor(() => {
      expect(screen.getByTestId('outbound-ops-table')).toBeInTheDocument();
      expect(screen.getByText(/op-idemp-8921a-qt/i)).toBeInTheDocument();
    });
  });

  it('filters sync events by search keyword', async () => {
    communicationsService.getOperationalAnalytics.mockResolvedValueOnce(null);
    communicationsService.getRecentWebhookEvents.mockResolvedValueOnce([]);
    communicationsService.getRecentOutboundOperations.mockResolvedValueOnce([]);

    renderWithRouter(<OperationalAnalyticsDashboard />);

    await waitFor(() => {
      expect(screen.getAllByText('pricing.sea@freel-logistics.com').length).toBeGreaterThan(0);
    });

    // Filter by keyword 'EVT-GM-98215'
    const searchInput = screen.getByTestId('analytics-search-input');
    fireEvent.change(searchInput, { target: { value: 'EVT-GM-98215' } });

    await waitFor(() => {
      expect(screen.getByText('EVT-GM-98215')).toBeInTheDocument();
      expect(screen.queryByText('EVT-MS-98214')).not.toBeInTheDocument();
    });
  });

  it('triggers manual mailbox sync and displays feedback banner', async () => {
    communicationsService.getOperationalAnalytics.mockResolvedValue(null);
    communicationsService.getRecentWebhookEvents.mockResolvedValue([]);
    communicationsService.getRecentOutboundOperations.mockResolvedValue([]);
    communicationsService.triggerSync.mockResolvedValueOnce({ success: true });

    renderWithRouter(<OperationalAnalyticsDashboard />);

    await waitFor(() => {
      expect(screen.getByTestId('trigger-resync-btn')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('trigger-resync-btn'));

    await waitFor(() => {
      expect(communicationsService.triggerSync).toHaveBeenCalledWith(1, false);
      expect(screen.getByTestId('cah-action-feedback')).toHaveTextContent(/Mailbox delta sync triggered successfully/i);
    });
  });
});
