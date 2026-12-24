import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import EmailSettingsPage from '../../../pages/dashboard/Settings/EmailSettingsPage';
import communicationsService from '../../../services/communicationsService';

let demoMode = true;
vi.mock('../../../services/demoInterceptor', () => ({ isDemoSession: () => demoMode }));

vi.mock('../../../services/communicationsService', () => ({
  default: {
    getAccounts: vi.fn(),
    getEmailSettings: vi.fn(),
    updateEmailSettings: vi.fn(),
    getAIProcessingActivity: vi.fn(),
    updateAccountConfiguration: vi.fn(),
    toggleAccountProcessing: vi.fn(),
    triggerSync: vi.fn(),
    disconnectAccount: vi.fn(),
    getAuthorizeUrl: vi.fn(),
  },
}));

vi.mock('../../../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

describe('EmailSettingsPage Component (Task 11)', () => {
  const mockAccounts = [
    {
      id: 1,
      email_address: 'logistics-ops@freel.com',
      display_name: 'Global Operations',
      provider: 'GRAPH',
      access_level: 'SHARED_TEAM',
      allowed_roles: ['OPERATIONS', 'SALES'],
      processing_enabled: true,
      status: 'CONNECTED',
      last_sync_at: '2026-11-13T10:00:00Z',
    },
    {
      id: 2,
      email_address: 'quotes@freel.com',
      display_name: 'Asia Pricing Desk',
      provider: 'GMAIL',
      access_level: 'ORGANIZATION',
      allowed_roles: [],
      processing_enabled: false,
      status: 'CONNECTED',
      last_sync_at: '2026-11-13T09:30:00Z',
    },
  ];

  const mockSettings = {
    org_id: 1,
    process_logistics_inquiries: true,
    track_email_threads: true,
    smart_filtering: true,
    rfq_detection_enabled: true,
    extract_routes: true,
    extract_equipment: true,
    extract_weights: true,
    extract_volumes: true,
    extract_incoterms: true,
    extract_ready_dates: true,
    extract_attachments: true,
    confidence_threshold: 0.80,
    require_manual_review: true,
    flag_missing_fields: true,
    flag_ambiguous_fields: true,
    clarification_drafts_enabled: true,
    failure_notifications_enabled: true,
    require_rfq_approval: true,
    require_reply_approval: true,
  };

  const mockActivity = {
    total_emails_synchronized: 150,
    emails_awaiting_classification: 5,
    logistics_emails_identified: 95,
    non_logistics_excluded: 50,
    potential_rfqs_detected: 42,
    rfqs_awaiting_review: 8,
    failed_processing_jobs: 0,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    communicationsService.getAccounts.mockResolvedValue(mockAccounts);
    communicationsService.getEmailSettings.mockResolvedValue(mockSettings);
    communicationsService.getAIProcessingActivity.mockResolvedValue(mockActivity);
  });

  it('renders header, telemetry cards, and connected mailboxes', async () => {
    render(
      <MemoryRouter>
        <EmailSettingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Email Settings & Configuration')).toBeInTheDocument();
    });

    // Check summary metrics
    expect(screen.getByText('2')).toBeInTheDocument(); // total connected mailboxes
    expect(screen.getByText('95')).toBeInTheDocument(); // logistics emails identified
    expect(screen.getByText('42')).toBeInTheDocument(); // potential rfqs detected
    expect(screen.getByText('50')).toBeInTheDocument(); // smart filtered non-logistics

    // Check mailboxes table
    expect(screen.getByText('logistics-ops@freel.com')).toBeInTheDocument();
    expect(screen.getByText('Global Operations')).toBeInTheDocument();
    expect(screen.getByText('Asia Pricing Desk')).toBeInTheDocument();
    expect(screen.getByText('quotes@freel.com')).toBeInTheDocument();

    // Check provider badges
    expect(screen.getByText('Outlook')).toBeInTheDocument();
    expect(screen.getByText('Gmail')).toBeInTheDocument();

    // Check processing badges
    expect(screen.getByText('AI Active')).toBeInTheDocument();
    expect(screen.getByText('AI Paused')).toBeInTheDocument();
  });

  it('renders zero-state when no mailboxes are connected', async () => {
    communicationsService.getAccounts.mockResolvedValue([]);

    render(
      <MemoryRouter>
        <EmailSettingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('No connected mailboxes')).toBeInTheDocument();
    });
    expect(screen.getByText(/Connect your Outlook or Gmail inbox/i)).toBeInTheDocument();
  });

  it('renders mandatory governance safeguards with ENFORCED (LOCKED) badges', async () => {
    render(
      <MemoryRouter>
        <EmailSettingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Mandatory Human Review & Governance Safeguards')).toBeInTheDocument();
    });

    expect(screen.getByText('Enforce Human Review Before RFQ Creation')).toBeInTheDocument();
    expect(screen.getByText('Enforce Operator Approval Before Customer Reply Dispatch')).toBeInTheDocument();

    const lockedBadges = screen.getAllByText(/ENFORCED \(LOCKED\)/i);
    expect(lockedBadges.length).toBe(2);
  });

  it('toggles AI Email Processing settings and persists to backend', async () => {
    communicationsService.updateEmailSettings.mockResolvedValue({
      ...mockSettings,
      smart_filtering: false,
    });

    render(
      <MemoryRouter>
        <EmailSettingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Smart filtering')).toBeInTheDocument();
    });

    const smartFilterRow = screen.getByText('Smart filtering').closest('.ws-toggle-row');
    const toggle = smartFilterRow.querySelector('input[type="checkbox"]');
    expect(toggle.checked).toBe(true);

    fireEvent.click(toggle);

    await waitFor(() => {
      expect(communicationsService.updateEmailSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          smart_filtering: false,
          require_rfq_approval: true,
          require_reply_approval: true,
        })
      );
    });
  });

  it('adjusts confidence threshold slider and saves setting', async () => {
    communicationsService.updateEmailSettings.mockResolvedValue({
      ...mockSettings,
      confidence_threshold: 0.85,
    });

    render(
      <MemoryRouter>
        <EmailSettingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('80%')).toBeInTheDocument();
    });

    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '0.85' } });
    fireEvent.mouseUp(slider);

    await waitFor(() => {
      expect(communicationsService.updateEmailSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          confidence_threshold: 0.85,
        })
      );
    });
  });

  it('opens and saves Configure Mailbox modal', async () => {
    communicationsService.updateAccountConfiguration.mockResolvedValue({
      ...mockAccounts[0],
      display_name: 'Updated Ops Mailbox',
      access_level: 'ORGANIZATION',
    });

    render(
      <MemoryRouter>
        <EmailSettingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Global Operations')).toBeInTheDocument();
    });

    const configureBtns = screen.getAllByRole('button', { name: 'Configure' });
    fireEvent.click(configureBtns[0]);

    await waitFor(() => {
      expect(screen.getByText('Configure Mailbox')).toBeInTheDocument();
    });

    // Check display name input
    const nameInput = screen.getByDisplayValue('Global Operations');
    fireEvent.change(nameInput, { target: { value: 'Updated Ops Mailbox' } });

    // Select Organization-Wide radio
    const orgRadio = screen.getByDisplayValue('ORGANIZATION');
    fireEvent.click(orgRadio);

    // Click Save
    const saveBtn = screen.getByRole('button', { name: 'Save Configuration' });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(communicationsService.updateAccountConfiguration).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          display_name: 'Updated Ops Mailbox',
          access_level: 'ORGANIZATION',
        })
      );
    });
  });

  it('triggers manual mailbox sync when button clicked', async () => {
    communicationsService.triggerSync.mockResolvedValue({ message: 'Sync queued' });

    render(
      <MemoryRouter>
        <EmailSettingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('logistics-ops@freel.com')).toBeInTheDocument();
    });

    // Open dropdown for first mailbox
    const iconBtns = screen.getAllByRole('button').filter(b => b.className.includes('ws-btn-icon'));
    fireEvent.click(iconBtns[0]);

    await waitFor(() => {
      expect(screen.getByText('Sync Mailbox')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Sync Mailbox'));

    await waitFor(() => {
      expect(communicationsService.triggerSync).toHaveBeenCalledWith(1);
    });
  });

  it('in demo mode, adds the sample mailbox from its button', async () => {
    communicationsService.getAccounts.mockResolvedValue([]);

    render(
      <MemoryRouter>
        <EmailSettingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('No connected mailboxes')).toBeInTheDocument();
    });

    const demoBtns = screen.getAllByRole('button', { name: /Use sample mailbox/i });
    expect(demoBtns.length).toBeGreaterThan(0);
    fireEvent.click(demoBtns[0]);

    await waitFor(() => {
      expect(screen.getByText('pricing.sea@freel-logistics.com')).toBeInTheDocument();
      expect(screen.getByText('Freight Pricing Desk (Gmail Demo)')).toBeInTheDocument();
    });
  });

  it('in demo mode, an unconfigured provider adds the sample mailbox', async () => {
    communicationsService.getAccounts.mockResolvedValue([]);
    communicationsService.getAuthorizeUrl.mockRejectedValue({
      code: 'PROVIDER_NOT_CONFIGURED',
      status: 503,
      message: 'Provider is not configured on the server. Please supply environment credentials.'
    });

    render(
      <MemoryRouter>
        <EmailSettingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('No connected mailboxes')).toBeInTheDocument();
    });

    const connectGmailBtns = screen.getAllByRole('button', { name: /Connect Gmail/i });
    fireEvent.click(connectGmailBtns[0]);

    await waitFor(() => {
      expect(screen.getByText('pricing.sea@freel-logistics.com')).toBeInTheDocument();
    });
  });
  it('for a real company, an unconfigured provider says so and adds no fake mailbox', async () => {
    demoMode = false;
    communicationsService.getAccounts.mockResolvedValue([]);
    communicationsService.getAuthorizeUrl.mockRejectedValue({ code: 'PROVIDER_NOT_CONFIGURED', status: 503, message: 'not configured' });
    render(
      <MemoryRouter>
        <EmailSettingsPage />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByText('No connected mailboxes')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Use sample mailbox/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Connect Gmail/i })[0]);
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.queryByText('pricing.sea@freel-logistics.com')).not.toBeInTheDocument();
    demoMode = true;
  });
});
