import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ShipmentDetail from '../../../pages/dashboard/Shipments/ShipmentDetail';
import api from '../../../services/api';
import { shipmentService } from '../../../services/shipmentService';

vi.mock('../../../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../../../services/shipmentService', () => ({
  shipmentService: {
    refreshShipmentTracking: vi.fn(),
  },
}));

vi.mock('../../../components/common/BusinessIntelligenceCard', () => ({
  default: () => <div data-testid="mock-bi-card">Business Intelligence Card</div>,
}));

vi.mock('../../../components/recommendations/ModuleRecommendationsWidget', () => ({
  default: () => <div data-testid="mock-module-recommendations">Recommendations Widget</div>,
}));

vi.mock('../../../pages/dashboard/Shipments/components/ShipmentOperationsIntelligenceSection', () => ({
  default: () => <div data-testid="mock-ops-copilot">Shipment Operations Intelligence Section</div>,
}));

vi.mock('../../../pages/dashboard/Shipments/DocumentWorkspace', () => ({
  default: () => <div data-testid="mock-doc-workspace">Documents Workspace</div>,
}));

vi.mock('../../../pages/dashboard/Shipments/FinanceWorkspace', () => ({
  default: () => <div data-testid="mock-fin-workspace">Financials Workspace</div>,
}));

vi.mock('../../../pages/dashboard/Shipments/BillingWorkspace', () => ({
  default: () => <div data-testid="mock-billing-workspace">Billing Workspace</div>,
}));

describe('ONE DCSA Track & Trace - Shipment Tracking Frontend', () => {
  const mockOneShipment = {
    id: 701,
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
    planned_eta: '2026-10-18T18:00:00Z',
    actual_arrival: null,
    closure_status: 'ACTIVE',
    container_numbers: 'ONEY1002001,ONEY1002002',
  };

  const mockOneMilestones = [
    {
      id: 71,
      milestone_code: 'GATE_IN_ORIGIN',
      name: 'Origin Terminal Gate In',
      status: 'COMPLETED',
      planned_date: '2026-09-30T10:00:00Z',
      actual_date: '2026-09-30T11:15:00Z',
      location: 'SGSIN',
      description: 'Container gated in at Singapore PSA Terminal (Bay 04).',
    },
    {
      id: 72,
      milestone_code: 'VESSEL_DEPARTURE',
      name: 'Vessel Departed Origin Port',
      status: 'COMPLETED',
      planned_date: '2026-10-01T08:00:00Z',
      actual_date: '2026-10-01T12:30:00Z',
      location: 'SGSIN',
      description: 'ONE APUS departed Singapore port. Voyage 2408W.',
    },
    {
      id: 73,
      milestone_code: 'VESSEL_ARRIVAL',
      name: 'Vessel Arrival Destination Port',
      status: 'PENDING',
      planned_date: '2026-11-20T18:00:00Z',
      actual_date: null,
      location: 'USLAX',
      description: 'Estimated berthing at Trapac Terminal, Port of Los Angeles.',
    },
    {
      id: 74,
      milestone_code: 'DISCHARGED',
      name: 'Container Discharged',
      status: 'PENDING',
      planned_date: '2026-11-22T06:00:00Z',
      actual_date: null,
      location: 'USLAX',
      description: 'Terminal discharge from vessel to staging yard.',
    },
  ];

  const mockOneTrackingSummary = {
    journey_progress_pct: 60,
    tracking_state: 'IN_TRANSIT',
    planned_etd: '2026-10-01T08:00:00Z',
    actual_etd: '2026-10-01T12:30:00Z',
    planned_eta: '2026-10-18T18:00:00Z',
    actual_arrival: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setupDefaultMocks = (customShipment = {}, customMilestones = null) => {
    api.get.mockImplementation((url) => {
      if (url.includes('/api/v1/shipments/701/tracking')) {
        return Promise.resolve(mockOneTrackingSummary);
      }
      if (url.includes('/api/v1/shipments/701')) {
        return Promise.resolve({
          shipment: { ...mockOneShipment, ...customShipment },
          milestones: customMilestones !== null ? customMilestones : mockOneMilestones,
          exceptions: [],
          documents: [],
        });
      }
      return Promise.resolve({});
    });
  };

  it('renders ONE shipment header, vessel, voyage and container lineage correctly', async () => {
    setupDefaultMocks();

    render(
      <MemoryRouter initialEntries={['/dashboard/shipments/701']}>
        <Routes>
          <Route path="/dashboard/shipments/:id" element={<ShipmentDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('SH-701');
    });

    // Check vessel and voyage
    expect(screen.getAllByText('ONE APUS').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('2408W').length).toBeGreaterThanOrEqual(1);

    // Check containers manifest
    expect(screen.getByText(/ONEY1002001/i)).toBeInTheDocument();
    expect(screen.getByText(/ONEY1002002/i)).toBeInTheDocument();

    // Check booking reference
    expect(screen.getByText('ONEY1002003')).toBeInTheDocument();
  });

  it('renders DCSA tracking milestones with clear distinction between actual and estimated events', async () => {
    // The sample arrival is 20 Nov 2026; pin "today" before it so the next
    // milestone reads ACTIVE rather than DELAYED whatever day the test runs.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T00:00:00Z'));
    try {
    setupDefaultMocks();

    render(
      <MemoryRouter initialEntries={['/dashboard/shipments/701?tab=milestones']}>
        <Routes>
          <Route path="/dashboard/shipments/:id" element={<ShipmentDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Operational Milestones')).toBeInTheDocument();
    });

    // Verify milestone list items
    expect(screen.getByText(/GATE IN ORIGIN/i)).toBeInTheDocument();
    expect(screen.getByText(/VESSEL DEPARTURE/i)).toBeInTheDocument();
    expect(screen.getByText(/VESSEL ARRIVAL/i)).toBeInTheDocument();
    expect(screen.getByText(/DISCHARGED/i)).toBeInTheDocument();

    // Verify actual milestones show completed badge
    const completedBadges = screen.getAllByText('COMPLETED');
    expect(completedBadges.length).toBe(2); // GATE_IN_ORIGIN and VESSEL_DEPARTURE

    // Verify actual checkmarks
    expect(screen.getAllByText(/✓ Actual:/i).length).toBe(2);

    // Verify pending milestones show pending/active
    expect(screen.getByText('ACTIVE')).toBeInTheDocument(); // Next active node (VESSEL_ARRIVAL)
    expect(screen.getByText('PENDING')).toBeInTheDocument(); // DISCHARGED
    } finally {
      vi.useRealTimers();
    }
  });

  it('triggers manual tracking synchronization on button click and displays success feedback', async () => {
    setupDefaultMocks();
    shipmentService.refreshShipmentTracking.mockResolvedValue({
      data: {
        success: true,
        message: 'ONE tracking sync completed (2 new events synchronized)',
        used_fallback: false,
      },
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/shipments/701?tab=milestones']}>
        <Routes>
          <Route path="/dashboard/shipments/:id" element={<ShipmentDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Operational Milestones')).toBeInTheDocument();
    });

    const syncBtn = screen.getByTitle('Sync live tracking milestones from carrier integration');
    fireEvent.click(syncBtn);

    await waitFor(() => {
      expect(shipmentService.refreshShipmentTracking).toHaveBeenCalledWith('701');
    });

    // Verify feedback banner
    await waitFor(() => {
      expect(screen.getByText('ONE tracking sync completed (2 new events synchronized)')).toBeInTheDocument();
    });
  });

  it('preserves existing milestone data and displays graceful error when carrier tracking refresh fails', async () => {
    setupDefaultMocks();
    shipmentService.refreshShipmentTracking.mockRejectedValue(new Error('ONE 503 Service Unavailable'));

    render(
      <MemoryRouter initialEntries={['/dashboard/shipments/701?tab=milestones']}>
        <Routes>
          <Route path="/dashboard/shipments/:id" element={<ShipmentDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Operational Milestones')).toBeInTheDocument();
    });

    const syncBtn = screen.getByTitle('Sync live tracking milestones from carrier integration');
    fireEvent.click(syncBtn);

    // Verify error feedback message appears
    await waitFor(() => {
      expect(
        screen.getByText('Unable to sync tracking from carrier right now. Showing existing operational tracking data.')
      ).toBeInTheDocument();
    });

    // Crucial: Verify that previous milestones remain rendered intact without crashing or clearing
    expect(screen.getByText(/GATE IN ORIGIN/i)).toBeInTheDocument();
    expect(screen.getByText(/VESSEL DEPARTURE/i)).toBeInTheDocument();
    expect(screen.getByText(/VESSEL ARRIVAL/i)).toBeInTheDocument();
  });

  it('handles empty milestone response with clean zero-state without crashing', async () => {
    setupDefaultMocks({}, []);

    render(
      <MemoryRouter initialEntries={['/dashboard/shipments/701?tab=milestones']}>
        <Routes>
          <Route path="/dashboard/shipments/:id" element={<ShipmentDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Milestones Not Available')).toBeInTheDocument();
    });

    expect(
      screen.getByText('Milestone information will appear when carrier updates are received for this shipment.')
    ).toBeInTheDocument();
  });

  it('resiliently handles missing optional fields (null voyage, missing location code)', async () => {
    setupDefaultMocks(
      { vessel_name: null, voyage_number: null },
      [
        {
          id: 99,
          milestone_code: 'TRANSSHIPMENT',
          name: 'Port Transshipment',
          status: 'COMPLETED',
          planned_date: null,
          actual_date: '2026-10-05T12:00:00Z',
          location: null,
          description: null,
        },
      ]
    );

    render(
      <MemoryRouter initialEntries={['/dashboard/shipments/701?tab=milestones']}>
        <Routes>
          <Route path="/dashboard/shipments/:id" element={<ShipmentDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Operational Milestones')).toBeInTheDocument();
    });

    expect(screen.getAllByText(/TRANSSHIPMENT/i).length).toBeGreaterThanOrEqual(1);
  });
});
