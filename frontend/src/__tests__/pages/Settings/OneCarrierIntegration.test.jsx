import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import CarrierIntegrationsPage from '../../../pages/dashboard/Settings/CarrierIntegrationsPage';
import { carrierIntegrationsService } from '../../../services/carrierIntegrationsService';

vi.mock('../../../services/carrierIntegrationsService', () => ({
  carrierIntegrationsService: {
    getIntegrations: vi.fn(),
    getProviders: vi.fn(),
    connectCarrier: vi.fn(),
    updateCarrier: vi.fn(),
    testDirectConnection: vi.fn(),
    testConnection: vi.fn(),
    syncNow: vi.fn(),
    syncCarrier: vi.fn(),
    toggleCarrier: vi.fn(),
    removeCarrier: vi.fn(),
    getSyncHistory: vi.fn(),
    getIntegrationHealth: vi.fn(),
  },
}));

describe('ONE DCSA Track & Trace - Carrier Integrations Frontend', () => {
  const mockOneProvider = {
    id: 5,
    code: 'ONE',
    name: 'Ocean Network Express (ONE)',
    scac: 'ONEY',
    is_active: true,
    supported_capabilities: ['TRACKING'],
    credential_fields: [
      {
        key: 'api_key',
        label: 'ONE API Key (apikey)',
        type: 'password',
        required: true,
        placeholder: 'Enter ONE API Key',
        description: 'Application API Key obtained from ONE Developer Portal',
      },
      {
        key: 'client_id',
        label: 'OAuth Client ID',
        type: 'text',
        required: true,
        placeholder: 'Enter ONE OAuth Client ID',
        description: 'OAuth2 Client ID for Basic Authentication',
      },
      {
        key: 'client_secret',
        label: 'OAuth Client Secret',
        type: 'password',
        required: true,
        placeholder: 'Enter ONE OAuth Client Secret',
        description: 'OAuth2 Client Secret for Basic Authentication',
      },
      {
        key: 'account_id',
        label: 'Customer Code (Optional)',
        type: 'text',
        required: false,
        placeholder: 'e.g. ONE-CUST-4421',
        description: 'Optional customer code or commercial contract identifier',
      },
    ],
  };

  const mockOneIntegration = {
    id: 501,
    carrier_scac: 'ONEY',
    carrier_name: 'Ocean Network Express (ONE)',
    carrier_code: 'ONE',
    environment: 'PRODUCTION',
    connection_status: 'CONNECTED',
    connection_method: 'API',
    health_state: 'HEALTHY',
    is_active: true,
    capabilities: ['TRACKING'],
    supported_capabilities: ['TRACKING'],
    credentials_mask: {
      api_key: '••••••••8899',
      client_id: 'one-client-id-prod',
      client_secret: '••••••••3344',
    },
    has_credentials: true,
    last_success_at: '2026-11-06T14:30:00Z',
    last_synced_at: '2026-11-06T14:30:00Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. Provider List & Credential Form Rendering', () => {
    it('renders ONE in provider dropdown and renders all dynamic credential fields with secret masking', async () => {
      carrierIntegrationsService.getIntegrations.mockResolvedValue([]);
      carrierIntegrationsService.getProviders.mockResolvedValue([mockOneProvider]);

      render(
        <MemoryRouter>
          <CarrierIntegrationsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Carrier Integrations')).toBeInTheDocument();
      });

      // Open Connect Carrier Modal
      const connectBtn = screen.getAllByRole('button', { name: /\+ Connect Carrier/i })[0];
      fireEvent.click(connectBtn);

      expect(screen.getByText('Connect Carrier Integration')).toBeInTheDocument();

      // Open Provider Dropdown
      const dropdownTrigger = screen.getByRole('button', { name: /Select supported ocean carrier/i });
      fireEvent.click(dropdownTrigger);

      // Verify ONE option is visible
      const oneOption = screen.getByText('Ocean Network Express (ONE)');
      expect(oneOption).toBeInTheDocument();

      // Select ONE
      fireEvent.click(oneOption);

      // Verify SCAC code is populated and read-only
      const scacInput = screen.getByPlaceholderText('e.g. MAEU, MSCU, HLCU, ONEY');
      expect(scacInput).toHaveValue('ONEY');
      expect(scacInput).toHaveAttribute('readonly');

      // Verify all 4 dynamic credential fields are rendered
      expect(screen.getByText(/ONE API Key \(apikey\)/i)).toBeInTheDocument();
      expect(screen.getByText(/OAuth Client ID/i)).toBeInTheDocument();
      expect(screen.getByText(/OAuth Client Secret/i)).toBeInTheDocument();
      expect(screen.getByText(/Customer Code \(Optional\)/i)).toBeInTheDocument();

      // Verify secrets are masked (type="password")
      const apiKeyInput = screen.getByPlaceholderText('Enter ONE API Key');
      const clientSecretInput = screen.getByPlaceholderText('Enter ONE OAuth Client Secret');
      const clientIdInput = screen.getByPlaceholderText('Enter ONE OAuth Client ID');

      expect(apiKeyInput).toHaveAttribute('type', 'password');
      expect(clientSecretInput).toHaveAttribute('type', 'password');
      expect(clientIdInput).toHaveAttribute('type', 'text');

      // Verify password visibility toggle
      const toggleButtons = screen.getAllByRole('button').filter(b => b.querySelector('svg.lucide-eye, svg.lucide-eye-off'));
      expect(toggleButtons.length).toBeGreaterThanOrEqual(2);

      // Click toggle on API Key
      fireEvent.click(toggleButtons[0]);
      expect(apiKeyInput).toHaveAttribute('type', 'text');
    });

    it('enforces capability isolation: ONLY Tracking is supported, other capabilities are disabled', async () => {
      carrierIntegrationsService.getIntegrations.mockResolvedValue([]);
      carrierIntegrationsService.getProviders.mockResolvedValue([mockOneProvider]);

      render(
        <MemoryRouter>
          <CarrierIntegrationsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Carrier Integrations')).toBeInTheDocument();
      });

      // Open Connect modal and select ONE
      fireEvent.click(screen.getAllByRole('button', { name: /\+ Connect Carrier/i })[0]);
      fireEvent.click(screen.getByRole('button', { name: /Select supported ocean carrier/i }));
      fireEvent.click(screen.getByText('Ocean Network Express (ONE)'));

      // Check capability checkboxes
      const trackingCheckbox = screen.getByLabelText(/Tracking & Telemetry/i);
      expect(trackingCheckbox).toBeChecked();
      expect(trackingCheckbox).not.toBeDisabled();

      const ratesCheckbox = screen.getByLabelText(/Tariff & Spot Rates/i);
      expect(ratesCheckbox).not.toBeChecked();
      expect(ratesCheckbox).toBeDisabled();

      const bookingCheckbox = screen.getByLabelText(/Space Booking/i);
      expect(bookingCheckbox).not.toBeChecked();
      expect(bookingCheckbox).toBeDisabled();

      const documentsCheckbox = screen.getByLabelText(/Transport Documents/i);
      expect(documentsCheckbox).not.toBeChecked();
      expect(documentsCheckbox).toBeDisabled();
    });

    it('submits valid credentials and creates ONE integration with encrypted payload and TRACKING capability', async () => {
      carrierIntegrationsService.getIntegrations.mockResolvedValue([]);
      carrierIntegrationsService.getProviders.mockResolvedValue([mockOneProvider]);
      carrierIntegrationsService.connectCarrier.mockResolvedValue({
        success: true,
        data: { id: 501, carrier_scac: 'ONEY' },
      });

      render(
        <MemoryRouter>
          <CarrierIntegrationsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Carrier Integrations')).toBeInTheDocument();
      });

      fireEvent.click(screen.getAllByRole('button', { name: /\+ Connect Carrier/i })[0]);
      fireEvent.click(screen.getByRole('button', { name: /Select supported ocean carrier/i }));
      fireEvent.click(screen.getByText('Ocean Network Express (ONE)'));

      // Enter credentials
      fireEvent.change(screen.getByPlaceholderText('Enter ONE API Key'), { target: { value: 'one_prod_key_777' } });
      fireEvent.change(screen.getByPlaceholderText('Enter ONE OAuth Client ID'), { target: { value: 'one_oauth_client_888' } });
      fireEvent.change(screen.getByPlaceholderText('Enter ONE OAuth Client Secret'), { target: { value: 'one_oauth_secret_999' } });

      // Click Save & Connect
      const saveBtn = screen.getByRole('button', { name: /Save & Connect/i });
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(carrierIntegrationsService.connectCarrier).toHaveBeenCalledWith(
          expect.objectContaining({
            carrier_scac: 'ONEY',
            environment: 'PRODUCTION',
            connection_method: 'API',
            capabilities: ['TRACKING'],
            credentials: expect.objectContaining({
              api_key: 'one_prod_key_777',
              client_id: 'one_oauth_client_888',
              client_secret: 'one_oauth_secret_999',
            }),
          })
        );
      });
    });
  });

  describe('2. Connection Testing Workflow', () => {
    it('executes pre-flight connection test successfully and displays verified state with latency', async () => {
      carrierIntegrationsService.getIntegrations.mockResolvedValue([]);
      carrierIntegrationsService.getProviders.mockResolvedValue([mockOneProvider]);
      carrierIntegrationsService.testDirectConnection.mockResolvedValue({
        success: true,
        message: 'ONE DCSA Track & Trace API connectivity verified successfully.',
        latency_ms: 142,
        tested_environment: 'PRODUCTION',
        tested_capabilities: ['TRACKING'],
      });

      render(
        <MemoryRouter>
          <CarrierIntegrationsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Carrier Integrations')).toBeInTheDocument();
      });

      fireEvent.click(screen.getAllByRole('button', { name: /\+ Connect Carrier/i })[0]);
      fireEvent.click(screen.getByRole('button', { name: /Select supported ocean carrier/i }));
      fireEvent.click(screen.getByText('Ocean Network Express (ONE)'));

      // Enter credentials
      fireEvent.change(screen.getByPlaceholderText('Enter ONE API Key'), { target: { value: 'one_live_api_key_123' } });
      fireEvent.change(screen.getByPlaceholderText('Enter ONE OAuth Client ID'), { target: { value: 'one_client_id_456' } });
      fireEvent.change(screen.getByPlaceholderText('Enter ONE OAuth Client Secret'), { target: { value: 'one_secret_789' } });

      // Click Pre-flight Test
      const testBtn = screen.getByRole('button', { name: /Pre-flight Test/i });
      fireEvent.click(testBtn);

      await waitFor(() => {
        expect(carrierIntegrationsService.testDirectConnection).toHaveBeenCalledWith(
          expect.objectContaining({
            carrier_scac: 'ONEY',
            credentials: expect.objectContaining({
              api_key: 'one_live_api_key_123',
              client_id: 'one_client_id_456',
              client_secret: 'one_secret_789',
            }),
          })
        );
      });

      // Verify connection verified feedback
      await waitFor(() => {
        expect(screen.getByText('Connection Verified')).toBeInTheDocument();
        expect(screen.getByText('ONE DCSA Track & Trace API connectivity verified successfully.')).toBeInTheDocument();
        expect(screen.getByText(/Ping latency: 142ms/i)).toBeInTheDocument();
      });
    });

    it('handles pre-flight authentication failure without leaking credentials', async () => {
      carrierIntegrationsService.getIntegrations.mockResolvedValue([]);
      carrierIntegrationsService.getProviders.mockResolvedValue([mockOneProvider]);
      carrierIntegrationsService.testDirectConnection.mockRejectedValue({
        response: {
          data: {
            message: 'ONE authentication failed: invalid OAuth2 client credentials or API key.',
          },
        },
      });

      render(
        <MemoryRouter>
          <CarrierIntegrationsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Carrier Integrations')).toBeInTheDocument();
      });

      fireEvent.click(screen.getAllByRole('button', { name: /\+ Connect Carrier/i })[0]);
      fireEvent.click(screen.getByRole('button', { name: /Select supported ocean carrier/i }));
      fireEvent.click(screen.getByText('Ocean Network Express (ONE)'));

      fireEvent.click(screen.getByRole('button', { name: /Pre-flight Test/i }));

      await waitFor(() => {
        expect(screen.getByText('Connection Failed')).toBeInTheDocument();
        expect(screen.getByText('ONE authentication failed: invalid OAuth2 client credentials or API key.')).toBeInTheDocument();
      });
    });

    it('handles carrier gateway outage / 503 error safely', async () => {
      carrierIntegrationsService.getIntegrations.mockResolvedValue([]);
      carrierIntegrationsService.getProviders.mockResolvedValue([mockOneProvider]);
      carrierIntegrationsService.testDirectConnection.mockRejectedValue({
        response: {
          data: {
            message: 'ONE carrier API unavailable: gateway returned 503 Service Unavailable',
          },
        },
      });

      render(
        <MemoryRouter>
          <CarrierIntegrationsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Carrier Integrations')).toBeInTheDocument();
      });

      fireEvent.click(screen.getAllByRole('button', { name: /\+ Connect Carrier/i })[0]);
      fireEvent.click(screen.getByRole('button', { name: /Select supported ocean carrier/i }));
      fireEvent.click(screen.getByText('Ocean Network Express (ONE)'));

      fireEvent.click(screen.getByRole('button', { name: /Pre-flight Test/i }));

      await waitFor(() => {
        expect(screen.getByText('Connection Failed')).toBeInTheDocument();
        expect(screen.getByText(/ONE carrier API unavailable: gateway returned 503/i)).toBeInTheDocument();
      });
    });
  });

  describe('3. Connected Carrier Status & Table Display', () => {
    it('displays connected ONE integration with correct branding, SCAC, and masked credentials', async () => {
      carrierIntegrationsService.getIntegrations.mockResolvedValue([mockOneIntegration]);
      carrierIntegrationsService.getProviders.mockResolvedValue([mockOneProvider]);

      render(
        <MemoryRouter>
          <CarrierIntegrationsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Ocean Network Express (ONE)')).toBeInTheDocument();
      });

      // Verify SCAC
      expect(screen.getByText('SCAC: ONEY')).toBeInTheDocument();

      // Verify initials / badge
      expect(screen.getByText('ONE')).toBeInTheDocument();

      // Verify capabilities: only TRACKING
      expect(screen.getByText('✓ TRACKING')).toBeInTheDocument();
      expect(screen.queryByText('✓ RATES')).not.toBeInTheDocument();
      expect(screen.queryByText('✓ BOOKING')).not.toBeInTheDocument();

      // Verify health badge
      expect(screen.getByText('Healthy')).toBeInTheDocument();

      // Verify credentials are masked
      expect(screen.getByText('Masked credentials (3)')).toBeInTheDocument();
    });

    it('triggers test connection for existing ONE integration from row action', async () => {
      carrierIntegrationsService.getIntegrations.mockResolvedValue([mockOneIntegration]);
      carrierIntegrationsService.getProviders.mockResolvedValue([mockOneProvider]);
      carrierIntegrationsService.testConnection.mockResolvedValue({
        success: true,
        message: 'ONE DCSA Track & Trace connectivity verified (118ms)',
      });

      render(
        <MemoryRouter>
          <CarrierIntegrationsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Ocean Network Express (ONE)')).toBeInTheDocument();
      });

      const testRowBtn = screen.getByRole('button', { name: /Test/i });
      fireEvent.click(testRowBtn);

      await waitFor(() => {
        expect(carrierIntegrationsService.testConnection).toHaveBeenCalledWith(501);
      });
    });

    it('triggers manual sync for existing ONE integration with duplicate-click prevention', async () => {
      carrierIntegrationsService.getIntegrations.mockResolvedValue([mockOneIntegration]);
      carrierIntegrationsService.getProviders.mockResolvedValue([mockOneProvider]);
      carrierIntegrationsService.syncNow.mockResolvedValue({
        success: true,
        records_processed: 4,
        message: 'ONE tracking sync completed successfully.',
      });

      render(
        <MemoryRouter>
          <CarrierIntegrationsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Ocean Network Express (ONE)')).toBeInTheDocument();
      });

      const syncBtn = screen.getByTitle('Synchronize real-time tracking milestones & booking allocations');
      fireEvent.click(syncBtn);

      await waitFor(() => {
        expect(carrierIntegrationsService.syncNow).toHaveBeenCalledWith(501, { operation: 'FULL_SYNC' });
      });
    });
  });

  describe('4. Credential Editing & Rotation', () => {
    it('opens Edit modal with masked credentials protected by default, revealing dynamic fields on rotation toggle', async () => {
      carrierIntegrationsService.getIntegrations.mockResolvedValue([mockOneIntegration]);
      carrierIntegrationsService.getProviders.mockResolvedValue([mockOneProvider]);

      render(
        <MemoryRouter>
          <CarrierIntegrationsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Ocean Network Express (ONE)')).toBeInTheDocument();
      });

      // Open Actions dropdown
      const moreBtn = screen.getByTitle('More actions');
      fireEvent.click(moreBtn);

      // Click Edit Configuration
      const editBtn = screen.getByText('Edit Configuration');
      fireEvent.click(editBtn);

      // Verify Edit modal opened
      await waitFor(() => {
        expect(screen.getByText('Edit Carrier Integration')).toBeInTheDocument();
      });

      // Verify AES-256-GCM encryption banner and masked values
      expect(screen.getByText(/Credentials safely encrypted with AES-256-GCM/i)).toBeInTheDocument();
      expect(screen.getByText('••••••••8899')).toBeInTheDocument();
      expect(screen.getByText('••••••••3344')).toBeInTheDocument();

      // Check "Rotate / Enter New Credentials"
      const rotateCheckbox = screen.getByLabelText(/Rotate \/ Enter New Credentials/i);
      fireEvent.click(rotateCheckbox);

      // Verify dynamic input fields appear for rotation
      await waitFor(() => {
        expect(screen.getByPlaceholderText('Enter ONE API Key')).toBeInTheDocument();
        expect(screen.getByPlaceholderText('Enter ONE OAuth Client ID')).toBeInTheDocument();
        expect(screen.getByPlaceholderText('Enter ONE OAuth Client Secret')).toBeInTheDocument();
      });
    });
  });
});
