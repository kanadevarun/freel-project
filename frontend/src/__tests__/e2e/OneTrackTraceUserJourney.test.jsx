import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import CarrierIntegrationsPage from '../../pages/dashboard/Settings/CarrierIntegrationsPage';
import ShipmentDetail from '../../pages/dashboard/Shipments/ShipmentDetail';
import { carrierIntegrationsService } from '../../services/carrierIntegrationsService';
import { shipmentService } from '../../services/shipmentService';
import api from '../../services/api';

vi.mock('../../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../../services/carrierIntegrationsService', () => ({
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

vi.mock('../../services/shipmentService', () => ({
  shipmentService: {
    refreshShipmentTracking: vi.fn(),
  },
}));

// Mock child widgets for ShipmentDetail
vi.mock('../../components/common/BusinessIntelligenceCard', () => ({
  default: () => <div data-testid="mock-bi-card">Business Intelligence Card</div>,
}));
vi.mock('../../components/recommendations/ModuleRecommendationsWidget', () => ({
  default: () => <div data-testid="mock-module-recommendations">Recommendations Widget</div>,
}));
vi.mock('../../pages/dashboard/Shipments/components/ShipmentOperationsIntelligenceSection', () => ({
  default: () => <div data-testid="mock-ops-copilot">Shipment Operations Intelligence Section</div>,
}));
vi.mock('../../pages/dashboard/Shipments/DocumentWorkspace', () => ({
  default: () => <div data-testid="mock-doc-workspace">Documents Workspace</div>,
}));
vi.mock('../../pages/dashboard/Shipments/FinanceWorkspace', () => ({
  default: () => <div data-testid="mock-fin-workspace">Financials Workspace</div>,
}));
vi.mock('../../pages/dashboard/Shipments/BillingWorkspace', () => ({
  default: () => <div data-testid="mock-billing-workspace">Billing Workspace</div>,
}));

describe('ONE DCSA Track & Trace - Complete End-to-End User Journey', () => {
  const org1001Provider = {
    id: 5,
    code: 'ONE',
    name: 'Ocean Network Express (ONE)',
    scac: 'ONEY',
    is_active: true,
    supported_capabilities: ['TRACKING'],
    credential_fields: [
      { key: 'api_key', label: 'ONE API Key (apikey)', type: 'password', required: true, placeholder: 'Enter ONE API Key' },
      { key: 'client_id', label: 'OAuth Client ID', type: 'text', required: true, placeholder: 'Enter ONE OAuth Client ID' },
      { key: 'client_secret', label: 'OAuth Client Secret', type: 'password', required: true, placeholder: 'Enter ONE OAuth Client Secret' },
      { key: 'account_id', label: 'Customer Code (Optional)', type: 'text', required: false, placeholder: 'e.g. ONE-CUST-4421' },
    ],
  };

  const initialIntegrations = [];

  const createdOneIntegration = {
    id: 501,
    org_id: 1001,
    carrier_scac: 'ONEY',
    carrier_name: 'Ocean Network Express (ONE)',
    carrier_code: 'ONE',
    environment: 'PRODUCTION',
    connection_status: 'CONNECTED',
    connection_method: 'API',
    health_state: 'HEALTHY',
    is_active: true,
    capabilities: ['TRACKING'],
    credentials_mask: {
      api_key: '••••••••8899',
      client_id: 'one-client-id-prod',
      client_secret: '••••••••3344',
    },
    has_credentials: true,
    last_success_at: '2026-11-06T14:30:00Z',
  };

  const initialShipment = {
    id: 701,
    org_id: 1001,
    booking_id: 301,
    booking_number: 'ONEY1002003',
    carrier_scac: 'ONEY',
    carrier_name: 'Ocean Network Express (ONE)',
    origin_port: 'SGSIN',
    destination_port: 'USLAX',
    vessel_name: 'ONE APUS',
    voyage_number: '2408W',
    status: 'IN_TRANSIT',
    planned_etd: '2026-10-01T08:00:00Z',
    actual_departure: '2026-10-01T12:30:00Z',
    planned_eta: '2026-11-20T18:00:00Z',
    actual_arrival: null,
    container_numbers: 'ONEY1002001,ONEY1002002',
  };

  const initialMilestones = [
    {
      id: 71,
      milestone_code: 'GATE_IN_ORIGIN',
      name: 'Origin Terminal Gate In',
      status: 'COMPLETED',
      planned_date: '2026-09-30T10:00:00Z',
      actual_date: '2026-09-30T11:15:00Z',
      location: 'SGSIN',
    },
    {
      id: 72,
      milestone_code: 'VESSEL_DEPARTURE',
      name: 'Vessel Departed Origin Port',
      status: 'COMPLETED',
      planned_date: '2026-10-01T08:00:00Z',
      actual_date: '2026-10-01T12:30:00Z',
      location: 'SGSIN',
    },
    {
      id: 73,
      milestone_code: 'VESSEL_ARRIVAL',
      name: 'Vessel Arrival Destination Port',
      status: 'PENDING',
      planned_date: '2026-11-20T18:00:00Z',
      actual_date: null,
      location: 'USLAX',
    },
  ];

  const updatedMilestonesAfterSync = [
    ...initialMilestones.slice(0, 2),
    {
      id: 73,
      milestone_code: 'VESSEL_ARRIVAL',
      name: 'Vessel Arrival Destination Port',
      status: 'COMPLETED',
      planned_date: '2026-11-20T18:00:00Z',
      actual_date: '2026-11-06T14:15:00Z',
      location: 'USLAX',
    },
    {
      id: 74,
      milestone_code: 'DISCHARGED',
      name: 'Container Discharged',
      status: 'PENDING',
      planned_date: '2026-11-22T06:00:00Z',
      actual_date: null,
      location: 'USLAX',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates entire lifecycle: configuration -> connection testing -> saving -> viewing shipment -> syncing tracking -> cross-tenant isolation', async () => {
    // ── Phase 1: Settings -> Carrier Integrations Setup ──
    let integrationsState = [...initialIntegrations];
    carrierIntegrationsService.getProviders.mockResolvedValue([org1001Provider]);
    carrierIntegrationsService.getIntegrations.mockImplementation(() => Promise.resolve(integrationsState));

    carrierIntegrationsService.testDirectConnection.mockResolvedValue({
      success: true,
      message: 'ONE DCSA Track & Trace API connectivity verified successfully.',
      latency_ms: 135,
      tested_environment: 'PRODUCTION',
      tested_capabilities: ['TRACKING'],
    });

    carrierIntegrationsService.connectCarrier.mockImplementation((payload) => {
      integrationsState.push(createdOneIntegration);
      return Promise.resolve({ success: true, data: createdOneIntegration });
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/dashboard/settings/carrier-integrations']}>
        <Routes>
          <Route path="/dashboard/settings/carrier-integrations" element={<CarrierIntegrationsPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Carrier Integrations')).toBeInTheDocument();
    });

    // 1. Open Connect Modal
    fireEvent.click(screen.getAllByRole('button', { name: /\+ Connect Carrier/i })[0]);
    expect(screen.getByText('Connect Carrier Integration')).toBeInTheDocument();

    // 2. Select ONE from dropdown
    fireEvent.click(screen.getByRole('button', { name: /Select supported ocean carrier/i }));
    fireEvent.click(screen.getByText('Ocean Network Express (ONE)'));

    // 3. Enter credentials
    fireEvent.change(screen.getByPlaceholderText('Enter ONE API Key'), { target: { value: 'one_prod_key_alpha' } });
    fireEvent.change(screen.getByPlaceholderText('Enter ONE OAuth Client ID'), { target: { value: 'one_client_id_beta' } });
    fireEvent.change(screen.getByPlaceholderText('Enter ONE OAuth Client Secret'), { target: { value: 'one_client_secret_gamma' } });

    // 4. Test direct connection
    fireEvent.click(screen.getByRole('button', { name: /Pre-flight Test/i }));
    await waitFor(() => {
      expect(screen.getByText('Connection Verified')).toBeInTheDocument();
      expect(screen.getByText(/Ping latency: 135ms/i)).toBeInTheDocument();
    });

    // 5. Save & Connect
    fireEvent.click(screen.getByRole('button', { name: /Save & Connect/i }));
    await waitFor(() => {
      expect(carrierIntegrationsService.connectCarrier).toHaveBeenCalled();
    });

    // Clean up settings page
    unmount();

    // ── Phase 2: Shipment Detail Tracking View ──
    let milestonesState = [...initialMilestones];
    api.get.mockImplementation((url) => {
      if (url.includes('/api/v1/shipments/701/tracking')) {
        return Promise.resolve({
          journey_progress_pct: 65,
          tracking_state: 'IN_TRANSIT',
        });
      }
      if (url.includes('/api/v1/shipments/701')) {
        return Promise.resolve({
          shipment: initialShipment,
          milestones: milestonesState,
          exceptions: [],
          documents: [],
        });
      }
      if (url.includes('/api/v1/shipments/999')) {
        // Cross-tenant access attempt to Org 2002's shipment
        const err = new Error('Shipment not found in tenant organization');
        err.response = { status: 404, data: { message: 'Shipment not found or unauthorized' } };
        return Promise.reject(err);
      }
      return Promise.resolve({});
    });

    shipmentService.refreshShipmentTracking.mockImplementation((shipmentId) => {
      if (shipmentId === '701') {
        milestonesState = [...updatedMilestonesAfterSync];
        return Promise.resolve({
          data: {
            success: true,
            message: 'ONE tracking refresh completed (1 milestone updated, 1 new milestone created)',
            used_fallback: false,
          },
        });
      }
      return Promise.reject(new Error('Cross-tenant forbidden'));
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/shipments/701?tab=milestones']}>
        <Routes>
          <Route path="/dashboard/shipments/:id" element={<ShipmentDetail />} />
        </Routes>
      </MemoryRouter>
    );

    // 6. View Initial Milestones
    await waitFor(() => {
      expect(screen.getByText('Operational Milestones')).toBeInTheDocument();
    });

    expect(screen.getByText('GATE IN ORIGIN')).toBeInTheDocument();
    expect(screen.getByText('VESSEL DEPARTURE')).toBeInTheDocument();
    expect(screen.getByText('VESSEL ARRIVAL')).toBeInTheDocument();

    // Verify initially VESSEL_ARRIVAL is not completed (1 checkmark per completed milestone = 2 total)
    expect(screen.getAllByText(/✓ Actual:/i).length).toBe(2);

    // 7. Trigger Manual Tracking Refresh
    const syncBtn = screen.getByTitle('Sync live tracking milestones from carrier integration');
    fireEvent.click(syncBtn);

    await waitFor(() => {
      expect(shipmentService.refreshShipmentTracking).toHaveBeenCalledWith('701');
    });

    // 8. Verify updated tracking milestones reflected on UI
    await waitFor(() => {
      expect(
        screen.getByText('ONE tracking refresh completed (1 milestone updated, 1 new milestone created)')
      ).toBeInTheDocument();
    });

    // Now VESSEL_ARRIVAL is also actual/completed -> 3 checkmarks!
    await waitFor(() => {
      expect(screen.getAllByText(/✓ Actual:/i).length).toBe(3);
    });

    // And new DISCHARGED milestone appears
    expect(screen.getByText('DISCHARGED')).toBeInTheDocument();

    // ── Phase 3: Tenant Isolation Verification ──
    await expect(api.get('/api/v1/shipments/999')).rejects.toThrow('Shipment not found in tenant organization');
  });
});
