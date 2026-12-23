import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import SchedulesPage from '../../../pages/dashboard/Schedules/SchedulesPage';
import mscCommercialSchedulesService from '../../../services/mscCommercialSchedulesService';
import { RBACContext } from '../../../context/RBACContext';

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

describe('TASK 4: MSC Commercial Schedules — Frontend React Implementation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockRoutesData = {
    carrier_code: 'MSC',
    carrier_scac: 'MSCU',
    solutions: [
      {
        solution_id: 'SOL-001',
        total_transit_time_days: 18,
        number_of_legs: 1,
        place_of_receipt: {
          location: { un_location_code: 'INNSA', location_name: 'Nhava Sheva' },
          service_type: 'CY',
        },
        place_of_delivery: {
          location: { un_location_code: 'NLRTM', location_name: 'Rotterdam' },
          service_type: 'CY',
        },
        legs: [
          {
            transport_call: {
              vessel: { vessel_name: 'MSC GULSUN', vessel_imo_number: '9811000' },
              carrier_service_code: 'IP1',
              carrier_voyage_number: '2401W',
              un_location_code: 'INNSA',
              facility_smdg_code: 'NSFT',
              facility_name: 'Nhava Sheva Freight Terminal',
              departure: { event_date_time: '2026-11-10T08:00:00Z', event_classifier_code: 'EST' },
              arrival: { event_date_time: '2026-11-28T14:00:00Z', event_classifier_code: 'EST' },
            },
            cut_off_times: [
              { cut_off_type: 'VGM', cut_off_date_time: '2026-11-08T18:00:00Z' },
              { cut_off_type: 'DOCUMENTATION', cut_off_date_time: '2026-11-07T12:00:00Z' },
            ],
          },
        ],
      },
    ],
    total_solutions: 1,
    next_page_cursor: 'cursor_page_2_abc',
    has_more: true,
    queried_at: '2026-10-31T12:00:00Z',
  };

  const mockVesselsData = {
    carrier_code: 'MSC',
    carrier_scac: 'MSCU',
    vessel_schedules: [
      {
        vessel: { vessel_name: 'MSC GULSUN', vessel_imo_number: '9811000' },
        carrier_service_code: 'IP1',
        universal_service_reference: 'SR-IP1-2026',
        carrier_voyage_number: '2401W',
        universal_voyage_reference: 'VR-2401W-MSCU',
        port_calls: [
          {
            transport_call_sequence_number: 1,
            un_location_code: 'INNSA',
            facility_name: 'Nhava Sheva Freight Terminal',
            facility_smdg_code: 'NSFT',
            departure: { event_date_time: '2026-11-10T08:00:00Z', event_classifier_code: 'ACT' },
          },
          {
            transport_call_sequence_number: 2,
            un_location_code: 'NLRTM',
            facility_name: 'ECT Delta Terminal',
            facility_smdg_code: 'ECT',
            arrival: { event_date_time: '2026-11-28T14:00:00Z', event_classifier_code: 'EST' },
          },
        ],
      },
    ],
    total_schedules: 1,
    next_page_cursor: '',
    has_more: false,
    queried_at: '2026-10-31T12:00:00Z',
  };

  const mockPortsData = {
    carrier_code: 'MSC',
    carrier_scac: 'MSCU',
    un_location_code: 'NLRTM',
    schedule_date: '2026-11-15',
    terminal_calls: [
      {
        terminal_code: 'ECT',
        terminal_name: 'ECT Delta Terminal',
        vessel: { vessel_name: 'MSC MAYA', vessel_imo_number: '9708679', is_dummy_vessel: false },
        carrier_service_code: 'LION',
        carrier_voyage_number: '2410W',
        event_type: 'ARRIVAL',
        event_classifier_code: 'EST',
        event_date_time: '2026-11-15T06:00:00Z',
        is_actual: false,
      },
      {
        terminal_code: 'RWG',
        terminal_name: 'Rotterdam World Gateway',
        vessel: { vessel_name: 'FEEDER DUMMY 01', vessel_imo_number: '0000000', is_dummy_vessel: true },
        carrier_service_code: 'FEEDER',
        carrier_voyage_number: 'FD001',
        event_type: 'DEPARTURE',
        event_classifier_code: 'ACT',
        event_date_time: '2026-11-15T18:00:00Z',
        is_actual: true,
      },
    ],
    total_events: 2,
    next_page_cursor: '',
    has_more: false,
    queried_at: '2026-10-31T12:00:00Z',
  };

  const renderWithRouter = (initialEntries = ['/dashboard/schedules']) => {
    return render(
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route path="/dashboard/schedules" element={<SchedulesPage />} />
          <Route path="/dashboard/rfqs" element={<div data-testid="rfqs-page">RFQ Page Target</div>} />
        </Routes>
      </MemoryRouter>
    );
  };

  // ── 1. MODULE ARCHITECTURE & TABS ──
  it('renders module title, compliance tags, and three primary section tabs', () => {
    renderWithRouter();

    expect(screen.getByText('MSC sailing schedules')).toBeInTheDocument();
    expect(screen.getByText(/MSC · Mediterranean Shipping Company/i)).toBeInTheDocument();
    // Technical spec tags are no longer shown to customers
    expect(screen.queryByText(/DCSA COMMERCIAL SCHEDULES/i)).not.toBeInTheDocument();

    // Verify all 3 primary tabs
    expect(screen.getByRole('tab', { name: /Point-to-Point Routes/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Vessel Schedules/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Port Schedules/i })).toBeInTheDocument();

    // Verify Indicative disclaimer is displayed
    expect(screen.getByText(/These are the carrier's planned sailings/i)).toBeInTheDocument();
  });

  it('switches between Routes, Vessels, and Ports tabs accurately', async () => {
    renderWithRouter();

    // Default tab is Point-to-Point Routes
    expect(screen.getByText('Find a sailing')).toBeInTheDocument();

    // Switch to Vessel Schedules
    fireEvent.click(screen.getByRole('tab', { name: /Vessel Schedules/i }));
    expect(screen.getByText('Search MSC Vessel Schedules')).toBeInTheDocument();

    // Switch to Port Schedules
    fireEvent.click(screen.getByRole('tab', { name: /Port Schedules/i }));
    expect(screen.getByText('Search MSC Port Schedules & Vessel Calls')).toBeInTheDocument();
  });

  // ── 2. POINT-TO-POINT ROUTES SECTION ──
  it('validates required origin and destination fields on route search', async () => {
    renderWithRouter();

    const originInput = screen.getByLabelText(/Place of Receipt/i);
    const destInput = screen.getByLabelText(/Place of Delivery/i);

    // Clear origin
    fireEvent.change(originInput, { target: { value: '' } });
    fireEvent.change(destInput, { target: { value: '' } });

    // Submit form
    const submitBtn = screen.getByRole('button', { name: /Find Routes/i });
    fireEvent.click(submitBtn);

    expect(screen.getByText(/Place of Receipt \(Origin UN\/LOCODE\) is required/i)).toBeInTheDocument();
    expect(screen.getByText(/Place of Delivery \(Destination UN\/LOCODE\) is required/i)).toBeInTheDocument();
    expect(mscCommercialSchedulesService.searchRoutes).not.toHaveBeenCalled();
  });

  it('enforces DCSA mutual exclusion between departure dates and arrival dates', async () => {
    renderWithRouter();

    // Fill departure dates
    const depStartInput = screen.getByLabelText(/Departing from/i);
    fireEvent.change(depStartInput, { target: { value: '2026-11-01' } });

    // Switch date mode to arrival and fill arrival dates
    const arrivalModeBtn = screen.getByRole('button', { name: /^Arrival date$/i });
    fireEvent.click(arrivalModeBtn);

    const arrStartInput = screen.getByLabelText(/Arriving from/i);
    fireEvent.change(arrStartInput, { target: { value: '2026-11-20' } });

    // Try invalid date range (End before Start)
    const arrEndInput = screen.getByLabelText(/Arriving until/i);
    fireEvent.change(arrEndInput, { target: { value: '2026-11-10' } });

    const submitBtn = screen.getByRole('button', { name: /Find Routes/i });
    fireEvent.click(submitBtn);

    expect(screen.getByText(/Arrival End Date cannot be before Start Date/i)).toBeInTheDocument();
  });

  it('successfully queries routes and renders route cards and visual timeline', async () => {
    mscCommercialSchedulesService.searchRoutes.mockResolvedValueOnce(mockRoutesData);
    renderWithRouter();

    const submitBtn = screen.getByRole('button', { name: /Find Routes/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mscCommercialSchedulesService.searchRoutes).toHaveBeenCalledWith(
        expect.objectContaining({
          placeOfReceipt: 'INNSA',
          placeOfDelivery: 'NLRTM',
          receiptTypeAtOrigin: 'CY',
          deliveryTypeAtDestination: 'CY',
          cargoType: 'DRY',
        })
      );
    });

    // Check results rendered
    await waitFor(() => {
      expect(document.querySelector('.count-txt')).toHaveTextContent(/Found \d+ sailing options?/i);
      expect(screen.getByText(/18 Days/i)).toBeInTheDocument();
      expect(screen.getByText('MSC GULSUN')).toBeInTheDocument();
      expect(screen.getByText(/IMO 9811000/i)).toBeInTheDocument();
      expect(screen.getByText('Direct Sailing')).toBeInTheDocument();
      expect(screen.getByText(/VGM Cut-Off:/i)).toBeInTheDocument();
    });
  });

  it('opens and closes the Route Detail Drawer with full leg breakdown and cut-offs', async () => {
    mscCommercialSchedulesService.searchRoutes.mockResolvedValueOnce(mockRoutesData);
    renderWithRouter();

    fireEvent.click(screen.getByRole('button', { name: /Find Routes/i }));

    await waitFor(() => {
      expect(screen.getByText('MSC GULSUN')).toBeInTheDocument();
    });

    // Open detail drawer
    const viewDetailsBtn = screen.getByRole('button', { name: /View Full Journey/i });
    fireEvent.click(viewDetailsBtn);

    await waitFor(() => {
      expect(screen.getByText(/Detailed Transport Leg Breakdown/i)).toBeInTheDocument();
      expect(screen.getByText(/Verified Gross Mass declaration submission/i)).toBeInTheDocument();
      expect(screen.getByText('Nhava Sheva Freight Terminal (NSFT)')).toBeInTheDocument();
    });

    // Close drawer
    const closeBtn = screen.getByLabelText(/Close drawer/i);
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByText(/Detailed Transport Leg Breakdown/i)).not.toBeInTheDocument();
    });
  });

  it('supports cursor pagination forward and preserves original search parameters', async () => {
    mscCommercialSchedulesService.searchRoutes
      .mockResolvedValueOnce(mockRoutesData)
      .mockResolvedValueOnce({
        ...mockRoutesData,
        solutions: [{ ...mockRoutesData.solutions[0], solution_id: 'SOL-002' }],
        next_page_cursor: '',
        has_more: false,
      });

    renderWithRouter();
    fireEvent.click(screen.getByRole('button', { name: /Find Routes/i }));

    await waitFor(() => {
      expect(screen.getByText(/Page 1/i)).toBeInTheDocument();
    });

    const nextBtn = screen.getByRole('button', { name: /Next Page/i });
    expect(nextBtn).not.toBeDisabled();

    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(mscCommercialSchedulesService.searchRoutes).toHaveBeenCalledWith(
        expect.objectContaining({
          placeOfReceipt: 'INNSA',
          placeOfDelivery: 'NLRTM',
          cursor: 'cursor_page_2_abc',
        })
      );
      expect(screen.getByText(/Page 2/i)).toBeInTheDocument();
    });
  });

  // ── 3. RFQ WORKFLOW INTEGRATION ──
  it('triggers "Use This Route for RFQ" and navigates with safe prefill parameters', async () => {
    mscCommercialSchedulesService.searchRoutes.mockResolvedValueOnce(mockRoutesData);
    renderWithRouter();

    fireEvent.click(screen.getByRole('button', { name: /Find Routes/i }));

    await waitFor(() => {
      expect(screen.getByText('MSC GULSUN')).toBeInTheDocument();
    });

    const rfqBtn = screen.getByRole('button', { name: /Use This Route for RFQ/i });
    fireEvent.click(rfqBtn);

    await waitFor(() => {
      expect(screen.getByTestId('rfqs-page')).toBeInTheDocument();
    });
  });

  // ── 4. VESSELS SECTION ──
  it('validates vessel search requiring at least one identifier and queries schedules', async () => {
    mscCommercialSchedulesService.searchVessels.mockResolvedValueOnce(mockVesselsData);
    renderWithRouter();

    // Switch to Vessels
    fireEvent.click(screen.getByRole('tab', { name: /Vessel Schedules/i }));

    const imoInput = screen.getByLabelText(/Vessel IMO Number/i);
    expect(imoInput).toHaveValue('9811000');

    // Submit valid search
    const submitBtn = screen.getByRole('button', { name: /Search Vessel Schedules/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mscCommercialSchedulesService.searchVessels).toHaveBeenCalledWith(
        expect.objectContaining({
          vesselIMONumber: '9811000',
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('vessel-results')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'MSC GULSUN' })).toBeInTheDocument();
      expect(screen.getByText(/Nhava Sheva Freight Terminal/i)).toBeInTheDocument();
      expect(screen.getByText(/ECT Delta Terminal/i)).toBeInTheDocument();
    });
  });

  it('rejects vessel search when all identifying fields are blank', async () => {
    renderWithRouter();
    fireEvent.click(screen.getByRole('tab', { name: /Vessel Schedules/i }));

    const imoInput = screen.getByLabelText(/Vessel IMO Number/i);
    fireEvent.change(imoInput, { target: { value: '' } });

    const submitBtn = screen.getByRole('button', { name: /Search Vessel Schedules/i });
    fireEvent.click(submitBtn);

    expect(screen.getByText(/Please provide at least one identifying filter/i)).toBeInTheDocument();
    expect(mscCommercialSchedulesService.searchVessels).not.toHaveBeenCalled();
  });

  // ── 5. PORTS SECTION ──
  it('validates UN/LOCODE & date and renders port movements with actual/estimated and dummy vessel tags', async () => {
    mscCommercialSchedulesService.searchPorts.mockResolvedValueOnce(mockPortsData);
    renderWithRouter();

    fireEvent.click(screen.getByRole('tab', { name: /Port Schedules/i }));

    const searchBtn = screen.getByRole('button', { name: /Search Port Calls/i });
    fireEvent.click(searchBtn);

    await waitFor(() => {
      expect(mscCommercialSchedulesService.searchPorts).toHaveBeenCalledWith(
        expect.objectContaining({
          unLocationCode: 'NLRTM',
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByText('MSC MAYA')).toBeInTheDocument();
      expect(screen.getByText('FEEDER DUMMY 01')).toBeInTheDocument();
      expect(screen.getByText(/Dummy \/ Feeder Vessel/i)).toBeInTheDocument();
      expect(screen.getAllByText(/ARRIVAL/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/DEPARTURE/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('handles API errors gracefully and displays error alert box', async () => {
    mscCommercialSchedulesService.searchRoutes.mockRejectedValueOnce({
      message: 'MSC Commercial Schedules upstream gateway timeout (HTTP 504)',
    });

    renderWithRouter();
    fireEvent.click(screen.getByRole('button', { name: /Find Routes/i }));

    await waitFor(() => {
      // Technical errors are shown as a plain message with a retry
      expect(screen.getByRole('alert')).toHaveTextContent(/Couldn't reach MSC/i);
      expect(screen.getByRole('button', { name: /Try again/i })).toBeInTheDocument();
    });
  });
});
