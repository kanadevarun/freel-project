import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import OperationalVesselSchedulePage from '../../../pages/dashboard/Schedules/OperationalVesselSchedulePage';
import mscOperationalVesselSchedulesService from '../../../services/mscOperationalVesselSchedulesService';

// Mock mscOperationalVesselSchedulesService
vi.mock('../../../services/mscOperationalVesselSchedulesService', () => ({
  default: {
    searchOperationalSchedules: vi.fn(),
    formatTimestampWithTimezone: vi.fn((dateStr) => {
      if (!dateStr) return { formatted: 'N/A', original: '', timezone: '' };
      return {
        formatted: '15 Oct 2026, 08:00',
        original: dateStr,
        timezone: dateStr.includes('+02:00') ? 'UTC+02:00' : 'UTC (Z)',
      };
    }),
  },
  mscOperationalVesselSchedulesService: {
    searchOperationalSchedules: vi.fn(),
    formatTimestampWithTimezone: vi.fn((dateStr) => {
      if (!dateStr) return { formatted: 'N/A', original: '', timezone: '' };
      return {
        formatted: '15 Oct 2026, 08:00',
        original: dateStr,
        timezone: dateStr.includes('+02:00') ? 'UTC+02:00' : 'UTC (Z)',
      };
    }),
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

describe('TASK 4: MSC Operational Vessel Schedule — Frontend React Implementation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockMockedOperationalData = {
    carrier_scac: 'MSCU',
    total_schedules: 2,
    next_page_cursor: 'cursor_token_page_2',
    has_more: true,
    queried_at: '2026-10-31T12:00:00Z',
    schedules: [
      {
        carrierServiceName: 'Great Lion Service',
        carrierServiceCode: 'FE1',
        universalServiceReference: 'SR12345A',
        vesselSchedules: [
          {
            vesselName: 'King of the Seas',
            vesselIMONumber: '9321483',
            mmsiNumber: '211281720',
            vesselCallSign: 'DGVK',
            vesselOperatorSMDGLinerCode: 'MSCU',
            isDummyVessel: false,
            transportCalls: [
              {
                portVisitReference: 'PVR-001',
                transportCallReference: 'TCR-001',
                carrierImportVoyageNumber: '2101E',
                carrierExportVoyageNumber: '2101W',
                universalImportVoyageReference: '2101E',
                universalExportVoyageReference: '2101W',
                location: {
                  locationName: 'Rotterdam Terminal',
                  locationType: 'PORT',
                  UNLocationCode: 'NLRTM',
                  facilitySMDGLocationCode: 'APMT',
                },
                statusCodes: ['OMIT'],
                timestamps: [
                  {
                    eventTypeCode: 'ARRI',
                    eventClassifierCode: 'ACT',
                    eventDateTime: '2026-10-15T08:00:00+02:00',
                    delayReasonCodes: ['WEA', 'CON'],
                    changeRemark: 'Adverse weather delay in English Channel',
                  },
                ],
              },
              {
                portVisitReference: 'PVR-002',
                transportCallReference: 'TCR-002',
                carrierImportVoyageNumber: '2101E',
                carrierExportVoyageNumber: '2101W',
                location: {
                  locationName: 'Antwerp Gateway',
                  locationType: 'PORT',
                  UNLocationCode: 'BEANR',
                  facilitySMDGLocationCode: '',
                },
                statusCodes: [],
                timestamps: [
                  {
                    eventTypeCode: 'DEPA',
                    eventClassifierCode: 'EST',
                    eventDateTime: '2026-10-18T14:00:00Z',
                    delayReasonCodes: [],
                    changeRemark: '',
                  },
                ],
              },
            ],
          },
          {
            vesselName: 'Dummy Feeder Connector',
            vesselIMONumber: '0000000',
            mmsiNumber: '',
            vesselCallSign: '',
            vesselOperatorSMDGLinerCode: 'MSCU',
            isDummyVessel: true,
            transportCalls: [],
          },
        ],
      },
      {
        carrierServiceName: 'Mediterranean Shuttle',
        carrierServiceCode: 'MED2',
        universalServiceReference: 'SR99999Z',
        vesselSchedules: [
          {
            vesselName: 'MSC GULSUN',
            vesselIMONumber: '9811000',
            mmsiNumber: '211281721',
            vesselCallSign: 'DXYZ',
            vesselOperatorSMDGLinerCode: 'MSCU',
            isDummyVessel: false,
            transportCalls: [],
          },
        ],
      },
    ],
  };

  const renderComponent = () => {
    return render(
      <MemoryRouter initialEntries={['/dashboard/operational-schedules']}>
        <Routes>
          <Route path="/dashboard/operational-schedules" element={<OperationalVesselSchedulePage />} />
          <Route path="/dashboard/schedules" element={<div>Commercial Schedules Page</div>} />
        </Routes>
      </MemoryRouter>
    );
  };

  // 1. Initial page rendering
  it('1. renders page title, official badges, and search parameters form', () => {
    renderComponent();

    expect(screen.getByText('MSC Operational Vessel Schedule')).toBeInTheDocument();
    expect(screen.getByText(/Search vessel schedules and explore operational port calls/i)).toBeInTheDocument();
    expect(screen.getByText('DCSA OPERATIONAL VESSEL SCHEDULE V1.0 / V3.0')).toBeInTheDocument();
    expect(screen.getByText('MSC MEDITERRANEAN SHIPPING COMPANY')).toBeInTheDocument();
    expect(screen.getByTestId('input-vesselIMONumber')).toBeInTheDocument();
    expect(screen.getByTestId('input-vesselName')).toBeInTheDocument();
    expect(screen.getByTestId('btn-search-operational')).toBeInTheDocument();
  });

  // 2. Search using Vessel Name
  it('2. executes search when Vessel Name is provided and queries API with vesselName filter', async () => {
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce(mockMockedOperationalData);

    renderComponent();

    const nameInput = screen.getByTestId('input-vesselName');
    fireEvent.change(nameInput, { target: { value: 'Great Lion' } });

    const submitBtn = screen.getByTestId('btn-search-operational');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mscOperationalVesselSchedulesService.searchOperationalSchedules).toHaveBeenCalledWith(
        expect.objectContaining({
          vesselName: 'Great Lion',
          limit: 100,
        })
      );
    });

    expect(screen.getByText('Great Lion Service')).toBeInTheDocument();
  });

  // 3. Search using Vessel IMO Number
  it('3. executes search when 7-digit IMO number is provided', async () => {
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce(mockMockedOperationalData);

    renderComponent();

    const imoInput = screen.getByTestId('input-vesselIMONumber');
    fireEvent.change(imoInput, { target: { value: '9321483' } });

    const submitBtn = screen.getByTestId('btn-search-operational');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mscOperationalVesselSchedulesService.searchOperationalSchedules).toHaveBeenCalledWith(
        expect.objectContaining({
          vesselIMONumber: '9321483',
          limit: 100,
        })
      );
    });

    expect(screen.getByText('King of the Seas')).toBeInTheDocument();
  });

  // 4. Validation when both identifying fields are missing
  it('4. displays validation error when both IMO and Vessel Name are empty', async () => {
    renderComponent();

    const submitBtn = screen.getByTestId('btn-search-operational');
    fireEvent.click(submitBtn);

    expect(screen.getByTestId('identifying-error')).toBeInTheDocument();
    expect(
      screen.getByText(/At least one of Vessel Name or 7-digit Vessel IMO Number must be provided/i)
    ).toBeInTheDocument();
    expect(mscOperationalVesselSchedulesService.searchOperationalSchedules).not.toHaveBeenCalled();
  });

  // 5. Invalid IMO format
  it('5. validates 7-digit IMO format and displays error for invalid inputs', async () => {
    renderComponent();

    const imoInput = screen.getByTestId('input-vesselIMONumber');
    fireEvent.change(imoInput, { target: { value: '12345' } });

    const submitBtn = screen.getByTestId('btn-search-operational');
    fireEvent.click(submitBtn);

    expect(screen.getByTestId('error-vesselIMONumber')).toBeInTheDocument();
    expect(screen.getByText(/Vessel IMO Number must be exactly 7 digits/i)).toBeInTheDocument();
    expect(mscOperationalVesselSchedulesService.searchOperationalSchedules).not.toHaveBeenCalled();
  });

  // 6. Invalid Universal Service Reference
  it('6. validates Universal Service Reference matching ^SR\\d{5}[A-Z]$', async () => {
    renderComponent();

    const imoInput = screen.getByTestId('input-vesselIMONumber');
    fireEvent.change(imoInput, { target: { value: '9321483' } });

    const usrInput = screen.getByTestId('input-universalServiceReference');
    fireEvent.change(usrInput, { target: { value: 'BADREF' } });

    const submitBtn = screen.getByTestId('btn-search-operational');
    fireEvent.click(submitBtn);

    expect(screen.getByTestId('error-universalServiceReference')).toBeInTheDocument();
    expect(mscOperationalVesselSchedulesService.searchOperationalSchedules).not.toHaveBeenCalled();
  });

  // 7. Optional filters (carrierServiceCode, dates, limit)
  it('7. sends optional filters when provided', async () => {
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce(mockMockedOperationalData);

    renderComponent();

    fireEvent.change(screen.getByTestId('input-vesselIMONumber'), { target: { value: '9321483' } });
    fireEvent.change(screen.getByTestId('input-carrierServiceCode'), { target: { value: 'FE1' } });
    fireEvent.change(screen.getByTestId('input-universalServiceReference'), { target: { value: 'SR12345A' } });
    fireEvent.change(screen.getByTestId('input-startDate'), { target: { value: '2026-10-01' } });
    fireEvent.change(screen.getByTestId('input-endDate'), { target: { value: '2026-10-31' } });
    fireEvent.change(screen.getByTestId('input-limit'), { target: { value: '50' } });

    fireEvent.click(screen.getByTestId('btn-search-operational'));

    await waitFor(() => {
      expect(mscOperationalVesselSchedulesService.searchOperationalSchedules).toHaveBeenCalledWith({
        vesselIMONumber: '9321483',
        carrierServiceCode: 'FE1',
        universalServiceReference: 'SR12345A',
        startDate: '2026-10-01',
        endDate: '2026-10-31',
        limit: 50,
      });
    });
  });

  // 8. Rendering multiple services
  it('8. renders multiple service schedules returned by the backend', async () => {
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce(mockMockedOperationalData);

    renderComponent();
    fireEvent.change(screen.getByTestId('input-vesselIMONumber'), { target: { value: '9321483' } });
    fireEvent.click(screen.getByTestId('btn-search-operational'));

    await waitFor(() => {
      expect(screen.getByText('Great Lion Service')).toBeInTheDocument();
      expect(screen.getByText('Mediterranean Shuttle')).toBeInTheDocument();
    });
  });

  // 9. Rendering multiple vessels under a service
  it('9. renders multiple vessels nested under the parent service schedule', async () => {
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce(mockMockedOperationalData);

    renderComponent();
    fireEvent.change(screen.getByTestId('input-vesselIMONumber'), { target: { value: '9321483' } });
    fireEvent.click(screen.getByTestId('btn-search-operational'));

    await waitFor(() => {
      expect(screen.getByText('King of the Seas')).toBeInTheDocument();
      expect(screen.getByText('Dummy Feeder Connector')).toBeInTheDocument();
      expect(screen.getByText('Dummy / Feeder Vessel')).toBeInTheDocument();
    });
  });

  // 10. Rendering multiple transport calls
  it('10. renders multiple transport calls in rotation sequence', async () => {
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce(mockMockedOperationalData);

    renderComponent();
    fireEvent.change(screen.getByTestId('input-vesselIMONumber'), { target: { value: '9321483' } });
    fireEvent.click(screen.getByTestId('btn-search-operational'));

    await waitFor(() => {
      expect(screen.getByText('NLRTM')).toBeInTheDocument();
      expect(screen.getByText('Rotterdam Terminal')).toBeInTheDocument();
      expect(screen.getByText('BEANR')).toBeInTheDocument();
      expect(screen.getByText('Antwerp Gateway')).toBeInTheDocument();
    });
  });

  // 11. Both supported location structures (UNLocationCode & facilitySMDGLocationCode)
  it('11. renders UN Location Code and facility SMDG code when provided', async () => {
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce(mockMockedOperationalData);

    renderComponent();
    fireEvent.change(screen.getByTestId('input-vesselIMONumber'), { target: { value: '9321483' } });
    fireEvent.click(screen.getByTestId('btn-search-operational'));

    await waitFor(() => {
      expect(screen.getByText('Terminal: APMT')).toBeInTheDocument();
      expect(screen.getByText('NLRTM')).toBeInTheDocument();
    });
  });

  // 12. Timestamp rendering and timezone preservation
  it('12. displays timestamps with event type, classifier code, delay reason, and remarks', async () => {
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce(mockMockedOperationalData);

    renderComponent();
    fireEvent.change(screen.getByTestId('input-vesselIMONumber'), { target: { value: '9321483' } });
    fireEvent.click(screen.getByTestId('btn-search-operational'));

    await waitFor(() => {
      expect(screen.getByText(/CONFIRMED ACTUAL/i)).toBeInTheDocument();
      expect(screen.getByText(/ARRIVAL/i)).toBeInTheDocument();
      expect(screen.getByText(/Delay Reason: WEA/i)).toBeInTheDocument();
      expect(screen.getByText(/Adverse weather delay in English Channel/i)).toBeInTheDocument();
      expect(screen.getByTestId('status-omitted')).toBeInTheDocument();
    });
  });

  // 13. Missing optional fields and empty arrays
  it('13. handles missing optional fields and empty transport calls gracefully without crashing', async () => {
    const minimalData = {
      carrier_scac: 'MSCU',
      total_schedules: 1,
      schedules: [
        {
          carrierServiceName: 'Minimal Service',
          carrierServiceCode: '',
          universalServiceReference: '',
          vesselSchedules: [
            {
              vesselName: 'Minimal Vessel',
              vesselIMONumber: '9321483',
              transportCalls: [],
            },
          ],
        },
      ],
    };

    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce(minimalData);

    renderComponent();
    fireEvent.change(screen.getByTestId('input-vesselIMONumber'), { target: { value: '9321483' } });
    fireEvent.click(screen.getByTestId('btn-search-operational'));

    await waitFor(() => {
      expect(screen.getByText('Minimal Service')).toBeInTheDocument();
      expect(screen.getByText('Minimal Vessel')).toBeInTheDocument();
      expect(screen.getByText(/No port calls scheduled for this vessel rotation/i)).toBeInTheDocument();
    });
  });

  // 14. Empty search results
  it('14. displays empty state when carrier returns zero schedules', async () => {
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce({
      carrier_scac: 'MSCU',
      total_schedules: 0,
      schedules: [],
    });

    renderComponent();
    fireEvent.change(screen.getByTestId('input-vesselIMONumber'), { target: { value: '9321483' } });
    fireEvent.click(screen.getByTestId('btn-search-operational'));

    await waitFor(() => {
      expect(screen.getByTestId('operational-empty-state')).toBeInTheDocument();
      expect(screen.getByText(/No Operational Vessel Schedules Found/i)).toBeInTheDocument();
    });
  });

  // 15. Backend error handling
  it('15. handles API error responses and renders safe error banner', async () => {
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockRejectedValueOnce({
      message: 'Carrier integration not found or disabled',
    });

    renderComponent();
    fireEvent.change(screen.getByTestId('input-vesselIMONumber'), { target: { value: '9321483' } });
    fireEvent.click(screen.getByTestId('btn-search-operational'));

    await waitFor(() => {
      expect(screen.getByTestId('search-error-banner')).toBeInTheDocument();
      expect(screen.getByText('Carrier integration not found or disabled')).toBeInTheDocument();
    });
  });

  // 16. Cursor-only pagination
  it('16. sends ONLY cursor on Next Page pagination without resending original search filters', async () => {
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce(mockMockedOperationalData);

    renderComponent();
    fireEvent.change(screen.getByTestId('input-vesselIMONumber'), { target: { value: '9321483' } });
    fireEvent.click(screen.getByTestId('btn-search-operational'));

    await waitFor(() => {
      expect(screen.getByText('Great Lion Service')).toBeInTheDocument();
    });

    // Mock page 2 response
    const mockPage2Data = {
      carrier_scac: 'MSCU',
      total_schedules: 1,
      next_page_cursor: '',
      has_more: false,
      schedules: [
        {
          carrierServiceName: 'Page 2 Lion Loop',
          carrierServiceCode: 'LL2',
          vesselSchedules: [],
        },
      ],
    };
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce(mockPage2Data);

    const nextBtn = screen.getByRole('button', { name: /Next/i });
    expect(nextBtn).toBeInTheDocument();
    fireEvent.click(nextBtn);

    await waitFor(() => {
      // CRITICAL CONTRACT ASSERTION: Query parameters must contain ONLY cursor!
      expect(mscOperationalVesselSchedulesService.searchOperationalSchedules).toHaveBeenLastCalledWith({
        cursor: 'cursor_token_page_2',
      });
      expect(screen.getByText('Page 2 Lion Loop')).toBeInTheDocument();
    });
  });

  // 17. Resetting results when a new search starts
  it('17. resets state and form fields when Reset button is clicked', async () => {
    mscOperationalVesselSchedulesService.searchOperationalSchedules.mockResolvedValueOnce(mockMockedOperationalData);

    renderComponent();
    fireEvent.change(screen.getByTestId('input-vesselIMONumber'), { target: { value: '9321483' } });
    fireEvent.click(screen.getByTestId('btn-search-operational'));

    await waitFor(() => {
      expect(screen.getByText('Great Lion Service')).toBeInTheDocument();
    });

    const resetBtn = screen.getByRole('button', { name: /Reset/i });
    fireEvent.click(resetBtn);

    expect(screen.getByTestId('input-vesselIMONumber').value).toBe('');
    expect(screen.queryByText('Great Lion Service')).not.toBeInTheDocument();
  });

  // 18. Switcher navigation to Commercial Schedules
  it('18. navigates between Commercial Schedules and Operational Schedules via switcher', () => {
    renderComponent();

    const commercialLink = screen.getByRole('link', { name: /Commercial Schedules/i });
    expect(commercialLink).toBeInTheDocument();
    expect(commercialLink.getAttribute('href')).toBe('/dashboard/schedules');
  });
});
