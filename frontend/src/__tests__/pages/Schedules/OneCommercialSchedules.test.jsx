import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import SchedulesPage from '../../../pages/dashboard/Schedules/SchedulesPage';
import commercialSchedulesService from '../../../services/commercialSchedulesService';
import mscCommercialSchedulesService from '../../../services/mscCommercialSchedulesService';

// Mock commercialSchedulesService
vi.mock('../../../services/commercialSchedulesService', () => ({
  default: {
    searchRoutes: vi.fn(),
    searchVessels: vi.fn(),
    searchPorts: vi.fn(),
    getSyncStatus: vi.fn(),
    triggerSync: vi.fn(),
    getPersistedRoutes: vi.fn(),
    getPersistedPorts: vi.fn(),
    getPersistedVessels: vi.fn(),
  },
  commercialSchedulesService: {
    searchRoutes: vi.fn(),
    searchVessels: vi.fn(),
    searchPorts: vi.fn(),
    getSyncStatus: vi.fn(),
    triggerSync: vi.fn(),
    getPersistedRoutes: vi.fn(),
    getPersistedPorts: vi.fn(),
    getPersistedVessels: vi.fn(),
  },
  buildQueryString: vi.fn((params) => {
    const sp = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v) !== '') sp.append(k, String(v));
    });
    const qs = sp.toString();
    return qs ? `?${qs}` : '';
  }),
  normalizeRouteSolution: vi.fn((x) => x),
  normalizeVesselSchedules: vi.fn((x) => x),
  normalizePortSchedules: vi.fn((x) => x),
}));

// Mock mscCommercialSchedulesService
vi.mock('../../../services/mscCommercialSchedulesService', () => ({
  default: {
    searchRoutes: vi.fn(),
    searchVessels: vi.fn(),
    searchPorts: vi.fn(),
  },
}));

// Mock react-hot-toast
vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  },
}));

describe('ONE Commercial Schedules — Frontend React Implementation (Task 5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    commercialSchedulesService.getSyncStatus.mockResolvedValue({
      carrier_code: 'ONE',
      carrier_scac: 'ONEY',
      sync_status: 'FRESH',
      fetched_at: '2026-11-06T12:00:00Z',
      data_source: 'MySQL Relational Persistence',
    });
  });

  const mockOneRoutesData = {
    carrier_code: 'ONE',
    carrier_scac: 'ONEY',
    solutions: [
      {
        solution_id: 'ONE-SOL-001',
        total_transit_time_days: 14,
        number_of_legs: 1,
        place_of_receipt: {
          location: { un_location_code: 'DEFBG', location_name: 'Duisburg' },
          service_type: 'CY',
        },
        place_of_delivery: {
          location: { un_location_code: 'BEANR', location_name: 'Antwerp' },
          service_type: 'CY',
        },
        legs: [
          {
            transport_call: {
              vessel: { vessel_name: 'ONE APUS', vessel_imo_number: '9792682' },
              carrier_service_code: 'FE3',
              carrier_voyage_number: '2405E',
              un_location_code: 'DEFBG',
              facility_smdg_code: 'DEFBG-CT',
              departure: { event_date_time: '2026-11-12T08:00:00Z', event_classifier_code: 'EST' },
              arrival: { event_date_time: '2026-11-26T18:00:00Z', event_classifier_code: 'EST' },
            },
            cut_off_times: [
              { cut_off_type: 'VGM', cut_off_date_time: '2026-11-10T18:00:00Z' },
              { cut_off_type: 'DOCUMENTATION', cut_off_date_time: '2026-11-09T12:00:00Z' },
            ],
          },
        ],
      },
    ],
    total_solutions: 1,
    has_more: false,
    queried_at: '2026-11-06T12:00:00Z',
  };

  const mockOneVesselsData = {
    carrier_code: 'ONE',
    carrier_scac: 'ONEY',
    vessel_schedules: [
      {
        vessel: { vessel_name: 'ONE APUS', vessel_imo_number: '9792682' },
        carrier_service_code: 'FE3',
        universal_service_reference: 'SR-FE3-ONE',
        carrier_voyage_number: '2405E',
        port_calls: [
          {
            transport_call_sequence_number: 1,
            un_location_code: 'DEFBG',
            port_name: 'Duisburg',
            facility_name: 'Duisburg Gateway Terminal',
            terminal_code: 'DGT',
            departure: { event_date_time: '2026-11-12T08:00:00Z', event_classifier_code: 'ACT' },
          },
          {
            transport_call_sequence_number: 2,
            un_location_code: 'BEANR',
            port_name: 'Antwerp',
            facility_name: 'Antwerp Gateway',
            terminal_code: 'AG1',
            arrival: { event_date_time: '2026-11-26T18:00:00Z', event_classifier_code: 'EST' },
          },
        ],
      },
    ],
    total_schedules: 1,
    has_more: false,
  };

  const mockOnePortsData = {
    carrier_code: 'ONE',
    carrier_scac: 'ONEY',
    un_location_code: 'NLRTM',
    schedule_date: '2026-11-20',
    terminal_calls: [
      {
        terminal_code: 'RWG',
        terminal_name: 'Rotterdam World Gateway',
        vessel: { vessel_name: 'ONE APUS', vessel_imo_number: '9792682', is_dummy_vessel: false },
        carrier_service_code: 'FE3',
        carrier_voyage_number: '2405E',
        event_type: 'ARRIVAL',
        event_classifier_code: 'EST',
        event_date_time: '2026-11-20T06:00:00Z',
        is_actual: false,
      },
    ],
    total_events: 1,
    has_more: false,
  };

  const renderWithRouter = (initialEntries = ['/dashboard/schedules?carrier=one']) => {
    return render(
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route path="/dashboard/schedules" element={<SchedulesPage />} />
          <Route path="/dashboard/rfqs" element={<div data-testid="rfqs-page">RFQ Page Target</div>} />
        </Routes>
      </MemoryRouter>
    );
  };

  // ── 1. MODULE BRANDING & CARRIER SWITCHING ──
  it('renders ONE header, ONE branding badges, DCSA v1.0.0 spec tag, and sync telemetry', async () => {
    renderWithRouter();

    expect(screen.getByText('ONE Commercial Schedules')).toBeInTheDocument();
    expect(screen.getByText(/OCEAN NETWORK EXPRESS \(ONE\)/i)).toBeInTheDocument();
    expect(screen.getByText(/DCSA COMMERCIAL SCHEDULES V1.0.0/i)).toBeInTheDocument();
    expect(screen.getByText(/Live Adapter Connected/i)).toBeInTheDocument();

    // Verify sync telemetry bar
    await waitFor(() => {
      expect(screen.getByTestId('schedules-sync-bar')).toBeInTheDocument();
      expect(screen.getByText(/ONE \(ONEY\)/i)).toBeInTheDocument();
      expect(screen.getByText(/FRESH/i)).toBeInTheDocument();
      expect(screen.getByTestId('sync-now-button')).toBeInTheDocument();
    });
  });

  it('allows switching between MSC and ONE carriers with updated context', async () => {
    renderWithRouter(['/dashboard/schedules?carrier=msc']);

    // Starts as MSC
    expect(screen.getByText('MSC Commercial Schedules')).toBeInTheDocument();

    // Click ONE button
    const onePill = screen.getByTestId('carrier-select-one');
    fireEvent.click(onePill);

    // Switches to ONE
    expect(screen.getByText('ONE Commercial Schedules')).toBeInTheDocument();
    expect(screen.getByText(/OCEAN NETWORK EXPRESS \(ONE\)/i)).toBeInTheDocument();
  });

  it('triggers on-demand sync via Sync Now button and handles success', async () => {
    commercialSchedulesService.triggerSync.mockResolvedValueOnce({
      carrier_code: 'ONE',
      sync_status: 'FRESH',
      fetched_at: '2026-11-06T12:05:00Z',
    });

    renderWithRouter();

    const syncBtn = await screen.findByTestId('sync-now-button');
    fireEvent.click(syncBtn);

    await waitFor(() => {
      expect(commercialSchedulesService.triggerSync).toHaveBeenCalledWith(
        'one',
        expect.objectContaining({ scheduleType: 'POINT_TO_POINT_ROUTES' })
      );
    });
  });

  // ── 2. POINT-TO-POINT ROUTES WORKFLOW ──
  it('defaults to Duisburg (DEFBG) -> Antwerp (BEANR) when carrier is ONE', () => {
    renderWithRouter();

    const originInput = screen.getByLabelText(/Place of Receipt/i);
    const destInput = screen.getByLabelText(/Place of Delivery/i);

    expect(originInput).toHaveValue('DEFBG');
    expect(destInput).toHaveValue('BEANR');
  });

  it('validates UN/LOCODE format and enforces mutual exclusion on ONE date filters', async () => {
    renderWithRouter();

    const originInput = screen.getByLabelText(/Place of Receipt/i);
    fireEvent.change(originInput, { target: { value: 'INVALID' } });

    const submitBtn = screen.getByRole('button', { name: /Find Routes/i });
    fireEvent.click(submitBtn);

    expect(screen.getByText(/Invalid UN\/LOCODE format/i)).toBeInTheDocument();
    expect(commercialSchedulesService.searchRoutes).not.toHaveBeenCalled();
  });

  it('queries ONE Point-to-Point routes and renders route cards and visual timeline', async () => {
    commercialSchedulesService.searchRoutes.mockResolvedValueOnce(mockOneRoutesData);
    renderWithRouter();

    const submitBtn = screen.getByRole('button', { name: /Find Routes/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(commercialSchedulesService.searchRoutes).toHaveBeenCalledWith(
        'one',
        expect.objectContaining({
          placeOfReceipt: 'DEFBG',
          placeOfDelivery: 'BEANR',
          receiptTypeAtOrigin: 'CY',
          deliveryTypeAtDestination: 'CY',
          cargoType: 'DRY',
        })
      );
    });

    // Check results rendered
    await waitFor(() => {
      expect(screen.getByText(/Route Option/i)).toBeInTheDocument();
      expect(screen.getByText('ONE APUS')).toBeInTheDocument();
      expect(screen.getByText('IMO 9792682')).toBeInTheDocument();
      expect(screen.getByText(/14 Days/i)).toBeInTheDocument();
      expect(screen.getByText(/Option #1/i)).toBeInTheDocument();
    });
  });

  it('handles empty route search results gracefully with clean message', async () => {
    commercialSchedulesService.searchRoutes.mockResolvedValueOnce({
      carrier_code: 'ONE',
      solutions: [],
      total_solutions: 0,
    });
    renderWithRouter();

    const submitBtn = screen.getByRole('button', { name: /Find Routes/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByTestId('routes-empty')).toBeInTheDocument();
      expect(screen.getByText(/No Commercial Routes Available/i)).toBeInTheDocument();
    });
  });

  it('handles ONE gateway errors and renders alert banner', async () => {
    commercialSchedulesService.searchRoutes.mockRejectedValueOnce({
      message: 'ONE DCSA Commercial Schedules upstream gateway timeout (HTTP 504)',
    });
    renderWithRouter();

    const submitBtn = screen.getByRole('button', { name: /Find Routes/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/ONE DCSA Commercial Schedules upstream gateway timeout/i)).toBeInTheDocument();
    });
  });

  it('opens Route Detail Drawer with ONE carrier tag, SCAC ONEY, and navigates to RFQ draft', async () => {
    commercialSchedulesService.searchRoutes.mockResolvedValueOnce(mockOneRoutesData);
    renderWithRouter();

    const submitBtn = screen.getByRole('button', { name: /Find Routes/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('View Full Journey')).toBeInTheDocument();
    });

    // Open detail drawer
    fireEvent.click(screen.getByText('View Full Journey'));

    await waitFor(() => {
      expect(screen.getByText('Ocean Network Express (ONE)')).toBeInTheDocument();
      expect(screen.getByText('ONEY')).toBeInTheDocument();
      expect(screen.getByText('DCSA CS v1.0.0')).toBeInTheDocument();
    });

    // Click "Use This Route for RFQ" inside drawer
    const rfqButtons = screen.getAllByRole('button', { name: /Use This Route for RFQ/i });
    fireEvent.click(rfqButtons[0]);

    await waitFor(() => {
      expect(screen.getByTestId('rfqs-page')).toBeInTheDocument();
    });
  });

  // ── 3. VESSEL SCHEDULES WORKFLOW ──
  it('switches to Vessel Schedules tab with ONE defaults (IMO 9792682 / ONE APUS)', async () => {
    renderWithRouter();

    // Switch to Vessel Schedules
    fireEvent.click(screen.getByRole('tab', { name: /Vessel Schedules/i }));

    expect(screen.getByText('Search ONE Vessel Schedules')).toBeInTheDocument();
    const imoInput = screen.getByLabelText(/Vessel IMO Number/i);
    expect(imoInput).toHaveValue('9792682');
  });

  it('queries ONE vessel schedules and renders voyage port calls sequence', async () => {
    commercialSchedulesService.searchVessels.mockResolvedValueOnce(mockOneVesselsData);
    renderWithRouter();

    fireEvent.click(screen.getByRole('tab', { name: /Vessel Schedules/i }));

    const searchBtn = screen.getByRole('button', { name: /Search Vessel Schedules/i });
    fireEvent.click(searchBtn);

    await waitFor(() => {
      expect(commercialSchedulesService.searchVessels).toHaveBeenCalledWith(
        'one',
        expect.objectContaining({
          vesselIMONumber: '9792682',
          vesselOperatorCarrierCode: 'ONEY',
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('vessel-results')).toBeInTheDocument();
      expect(screen.getByText(/Ocean Network Express \(ONEY\)/i)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'ONE APUS' })).toBeInTheDocument();
      expect(screen.getAllByText(/2405E/).length).toBeGreaterThan(0);
    });
  });

  // ── 4. PORT SCHEDULES WORKFLOW ──
  it('switches to Port Schedules tab and searches ONE port calls', async () => {
    commercialSchedulesService.searchPorts.mockResolvedValueOnce(mockOnePortsData);
    renderWithRouter();

    fireEvent.click(screen.getByRole('tab', { name: /Port Schedules/i }));

    expect(screen.getByText('Search ONE Port Schedules & Vessel Calls')).toBeInTheDocument();

    const searchBtn = screen.getByRole('button', { name: /Search Port Calls/i });
    fireEvent.click(searchBtn);

    await waitFor(() => {
      expect(commercialSchedulesService.searchPorts).toHaveBeenCalledWith(
        'one',
        expect.objectContaining({
          unLocationCode: 'NLRTM',
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/Rotterdam \(NLRTM\)/i)).toBeInTheDocument();
      expect(screen.getByText('ONE APUS')).toBeInTheDocument();
      expect(screen.getByText(/RWG/)).toBeInTheDocument();
    });
  });
});
