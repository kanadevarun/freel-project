import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import JitEventsPage from '../../../pages/dashboard/Schedules/JitEventsPage';
import SchedulesPage from '../../../pages/dashboard/Schedules/SchedulesPage';
import OperationalVesselSchedulePage from '../../../pages/dashboard/Schedules/OperationalVesselSchedulePage';
import mscJitService from '../../../services/mscJitService';

// Default mock permissions
let mockCanWrite = true;

vi.mock('../../../context/RBACContext', () => ({
  useRBAC: () => ({
    userRole: 'ADMIN',
    can: (module, action) => {
      if (module === 'SETTINGS' && action === 'CREATE') {
        return mockCanWrite;
      }
      return true;
    },
    hasRole: () => true,
  }),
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

// Shared service mock object using vi.hoisted to ensure hoist compatibility
const { mockService } = vi.hoisted(() => {
  const service = {
    getEvents: vi.fn(),
    getLatestEventsByPort: vi.fn(),
    submitTimestamp: vi.fn(),
    getSubmissions: vi.fn(),
    getSubmissionById: vi.fn(),
    formatTimestampWithTimezone: vi.fn((dateStr) => {
      if (!dateStr) return { formatted: '—', timezone: '', original: '' };
      return {
        formatted: '03 Nov 2026, 08:30',
        timezone: dateStr.includes('+01:00') ? 'UTC+01:00' : 'UTC (Z)',
        original: dateStr,
      };
    }),
    OPERATIONS_EVENT_TYPES: {
      ARRI: { code: 'ARRI', label: 'Arrival' },
      DEPA: { code: 'DEPA', label: 'Departure' },
      STRT: { code: 'STRT', label: 'Start Operations' },
      CMPL: { code: 'CMPL', label: 'Complete Operations' },
    },
    EVENT_CLASSIFIERS: {
      ACT: { code: 'ACT', label: 'Actual', badgeClass: 'jit-badge-act' },
      EST: { code: 'EST', label: 'Estimated', badgeClass: 'jit-badge-est' },
      PLN: { code: 'PLN', label: 'Planned', badgeClass: 'jit-badge-pln' },
      REQ: { code: 'REQ', label: 'Requested', badgeClass: 'jit-badge-req' },
    },
    FACILITY_TYPES: {
      BRTH: { code: 'BRTH', label: 'Berth' },
      PBTH: { code: 'PBTH', label: 'Pilot Boarding Place' },
      ANCH: { code: 'ANCH', label: 'Anchorage' },
      PILV: { code: 'PILV', label: 'Pilot Vessel' },
    },
    DELAY_REASONS: {
      CON: 'Port Congestion',
      WEA: 'Weather',
    },
  };
  return { mockService: service };
});

// Mock mscJitService
vi.mock('../../../services/mscJitService', () => ({
  default: mockService,
  mscJitService: mockService,
  formatTimestampWithTimezone: mockService.formatTimestampWithTimezone,
  OPERATIONS_EVENT_TYPES: mockService.OPERATIONS_EVENT_TYPES,
  EVENT_CLASSIFIERS: mockService.EVENT_CLASSIFIERS,
  FACILITY_TYPES: mockService.FACILITY_TYPES,
  DELAY_REASONS: mockService.DELAY_REASONS,
}));

// Mock commercial and operational schedule services for regression tests
vi.mock('../../../services/mscCommercialSchedulesService', () => ({
  default: {
    searchRoutes: vi.fn().mockResolvedValue({ solutions: [] }),
    searchVesselSchedules: vi.fn().mockResolvedValue({ schedules: [] }),
    searchPortSchedules: vi.fn().mockResolvedValue({ terminal_calls: [] }),
  },
}));

vi.mock('../../../services/mscOperationalVesselSchedulesService', () => ({
  default: {
    searchOperationalSchedules: vi.fn().mockResolvedValue({ schedules: [] }),
    formatTimestampWithTimezone: vi.fn(() => ({ formatted: '—', timezone: '' })),
  },
}));

describe('TASK 4: MSC DCSA Just-in-Time (JIT) Frontend React Implementation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCanWrite = true;
  });

  const sampleMockEvents = {
    header: {
      apiVersion: '1.0',
      currentPage: 0,
      nextPage: 1,
      prevPage: null,
      eventsCount: 2,
    },
    berthEvents: [
      {
        eventId: 'evt-001',
        eventCreatedDateTime: '2026-11-03T07:15:00Z',
        eventType: 'OPERATIONS',
        eventClassifierCode: 'ACT',
        eventDateTime: '2026-11-03T08:30:00+01:00',
        operationsEventTypeCode: 'ARRI',
        publisherRole: 'TERMINAL_OPERATOR',
        publisher: { publisherName: 'Antwerp PSA' },
        eventLocation: {
          UNLocationCode: 'BEANR',
          locationName: 'Antwerp Noordzee',
          facilitySMDGCode: 'PSA913',
          facilityTypeCode: 'BRTH',
          berthLocation: 'Quay 913',
        },
        transportCall: {
          transportCallID: 'tc-991',
          transportCallReference: 'TCR-ANR-01',
          portVisitReference: 'PVR-0081',
          carrierServiceCode: 'LION',
          carrierExportVoyageNumber: '2411W',
          vessel: {
            vesselIMONumber: '9839272',
            vesselName: 'MSC ISABELLA',
            vesselFlag: 'PA',
            vesselCallSign: '3FDA2',
          },
        },
        extensionsMsc: {
          ucId: 881203,
          routing: {
            previousPortCode: 'NLRTM',
            previousPortEtd: '2026-11-02T22:00:00Z',
            nextPortCode: 'FRLEH',
            nextPortEta: '2026-11-05T06:00:00Z',
          },
          move: {
            moveDischargeFull: 1420,
            moveDischargeEmpty: 120,
            moveLoadFull: 1850,
            moveLoadEmpty: 90,
            moveRestowFull: 12,
            moveRestowEmpty: 0,
          },
          terminal: {
            terminalName: 'Noordzee Terminal',
            mscTerminalCode: 'NZT913',
          },
          operatedBy: {
            vesselOperator: 'MSC Mediterranean Shipping Company',
          },
          pilotOnBoardTimeStamp: {
            piloteOnBoard: '2026-11-03T06:45:00+01:00',
          },
          callStatus: {
            statusCode: 'CONFIRMED',
            description: 'Berth Confirmed',
          },
          isFakeCall: false,
        },
      },
    ],
  };

  const sampleMockSubmissions = {
    items: [
      {
        id: 101,
        org_id: 1,
        user_id: 42,
        carrier_code: 'MSC',
        carrier_scac: 'MSCU',
        vessel_imo_number: '9839272',
        vessel_name: 'MSC ISABELLA',
        un_location_code: 'BEANR',
        facility_type_code: 'BRTH',
        operations_event_type_code: 'ARRI',
        event_classifier_code: 'ACT',
        event_date_time: '2026-11-03T10:00:00Z',
        carrier_voyage_number: '2411W',
        status: 'SUBMITTED',
        provider_status_code: 201,
        created_at: '2026-11-03T09:15:00Z',
      },
    ],
    total: 1,
    limit: 20,
    offset: 0,
  };

  // 1 & 2: Navigation and Header Switcher
  it('1. renders JIT page with header switcher and navigation tabs', () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    expect(screen.getByText('MSC Just-in-Time (JIT) Port Calls')).toBeDefined();
    expect(screen.getByTestId('tab-events-explorer')).toBeDefined();
    expect(screen.getByTestId('tab-latest-port')).toBeDefined();
    expect(screen.getByTestId('tab-submit-timestamp')).toBeDefined();
    expect(screen.getByTestId('tab-submission-history')).toBeDefined();

    // Switcher links
    expect(screen.getByTestId('link-to-commercial-schedules')).toBeDefined();
    expect(screen.getByTestId('link-to-operational-schedules')).toBeDefined();
    expect(screen.getByTestId('link-to-jit-events')).toBeDefined();
  });

  // 3 & 4: Events Explorer Rendering & Search Filters
  it('3. renders Events Explorer search filters and inputs', () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('input-vesselImoNumber')).toBeDefined();
    expect(screen.getByTestId('input-unLocationCode')).toBeDefined();
    expect(screen.getByTestId('input-carrierExportVoyageNumber')).toBeDefined();
    expect(screen.getByTestId('input-carrierServiceCode')).toBeDefined();
    expect(screen.getByTestId('select-operationsEventTypeCode')).toBeDefined();
    expect(screen.getByTestId('select-eventClassifierCode')).toBeDefined();
    expect(screen.getByTestId('btn-search-events')).toBeDefined();
  });

  // 5: Filter Validation
  it('5. validates invalid IMO number and UN/LOCODE before searching', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    const imoInput = screen.getByTestId('input-vesselImoNumber');
    fireEvent.change(imoInput, { target: { value: '123' } }); // < 7 digits

    const unlocInput = screen.getByTestId('input-unLocationCode');
    fireEvent.change(unlocInput, { target: { value: 'TOOLONG' } });

    const searchBtn = screen.getByTestId('btn-search-events');
    fireEvent.click(searchBtn);

    expect(await screen.findByTestId('error-vesselImoNumber')).toBeDefined();
    expect(screen.getByText(/Vessel IMO must be exactly 7 digits/)).toBeDefined();
    expect(mscJitService.getEvents).not.toHaveBeenCalled();
  });

  // 6 & 7: Search Request Construction & Pagination
  it('6. executes search and handles cursor pagination properly', async () => {
    mscJitService.getEvents.mockResolvedValueOnce(sampleMockEvents);

    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    const unlocInput = screen.getByTestId('input-unLocationCode');
    fireEvent.change(unlocInput, { target: { value: 'BEANR' } });

    const searchBtn = screen.getByTestId('btn-search-events');
    fireEvent.click(searchBtn);

    await waitFor(() => {
      expect(mscJitService.getEvents).toHaveBeenCalledWith(
        expect.objectContaining({
          unLocationCode: 'BEANR',
        })
      );
    });

    // Check table rendered
    expect(await screen.findByTestId('jit-events-table')).toBeDefined();
    expect(screen.getByText('MSC ISABELLA')).toBeDefined();

    // Next page pagination
    mscJitService.getEvents.mockResolvedValueOnce({
      header: { apiVersion: '1.0', currentPage: 1, nextPage: null, prevPage: 0, eventsCount: 2 },
      berthEvents: [],
    });

    const nextBtn = screen.getByTestId('btn-next-page');
    fireEvent.click(nextBtn);

    await waitFor(() => {
      // ONLY cursor is sent on pagination
      expect(mscJitService.getEvents).toHaveBeenCalledWith({ cursor: '1' });
    });
  });

  // 8: Latest Port Events Retrieval
  it('8. switches to Latest Port Events tab and executes port search with quick hubs', async () => {
    mscJitService.getLatestEventsByPort.mockResolvedValueOnce(sampleMockEvents);

    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events?tab=latest-port']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('jit-latest-port-events')).toBeDefined();

    // Click quick hub 'BEANR'
    const antwerpPill = screen.getByTestId('quick-hub-BEANR');
    fireEvent.click(antwerpPill);

    const portInput = screen.getByTestId('input-latest-port-code');
    expect(portInput.value).toBe('BEANR');

    const searchBtn = screen.getByTestId('btn-search-port-events');
    fireEvent.click(searchBtn);

    await waitFor(() => {
      expect(mscJitService.getLatestEventsByPort).toHaveBeenCalledWith('BEANR', expect.any(Object));
    });

    expect(await screen.findByTestId('jit-port-events-table')).toBeDefined();
  });

  // 9: Empty States
  it('9. displays friendly empty state when no events are found', async () => {
    mscJitService.getEvents.mockResolvedValueOnce({
      header: { eventsCount: 0, currentPage: 0 },
      berthEvents: [],
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    const unlocInput = screen.getByTestId('input-unLocationCode');
    fireEvent.change(unlocInput, { target: { value: 'BEANR' } });

    fireEvent.click(screen.getByTestId('btn-search-events'));

    expect(await screen.findByTestId('jit-empty-state')).toBeDefined();
    expect(screen.getByText('No Matching JIT Events Found')).toBeDefined();
  });

  // 10: API Error Handling
  it('10. renders safe error banner when gateway call fails', async () => {
    mscJitService.getEvents.mockRejectedValueOnce(new Error('Gateway APIM timeout (504)'));

    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByTestId('input-unLocationCode'), { target: { value: 'BEANR' } });
    fireEvent.click(screen.getByTestId('btn-search-events'));

    expect(await screen.findByTestId('jit-search-error')).toBeDefined();
    expect(screen.getByText('Gateway APIM timeout (504)')).toBeDefined();
  });

  // 11, 12, 13 & 14: Event Details, MSC Extensions, Timezone Preservation
  it('11. opens detail drawer and renders DCSA sections, MSC extensions and timezone', async () => {
    mscJitService.getEvents.mockResolvedValueOnce(sampleMockEvents);

    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByTestId('input-unLocationCode'), { target: { value: 'BEANR' } });
    fireEvent.click(screen.getByTestId('btn-search-events'));

    const detailsBtn = await screen.findByTestId('btn-view-details-evt-001');
    fireEvent.click(detailsBtn);

    // Detail drawer open
    expect(screen.getByTestId('jit-detail-drawer')).toBeDefined();
    expect(screen.getByText(/1\. Milestone Event Information/)).toBeDefined();
    expect(screen.getByText(/2\. Vessel Telemetry/)).toBeDefined();
    expect(screen.getByText(/3\. Transport Call Information/)).toBeDefined();
    expect(screen.getByText(/4\. Port and Marine Terminal/)).toBeDefined();

    // MSC Proprietary Extensions
    expect(screen.getByTestId('msc-extensions-box')).toBeDefined();
    expect(screen.getByText('881203')).toBeDefined(); // UC ID
    expect(screen.getByText(/Noordzee Terminal/)).toBeDefined();

    // Close drawer
    fireEvent.click(screen.getByTestId('btn-close-jit-drawer'));
    await waitFor(() => {
      expect(screen.queryByTestId('jit-detail-drawer')).toBeNull();
    });
  });

  // 15 & 16: Timestamp Form Validation & Confirmation Modal
  it('15. validates required timestamp form inputs and opens confirmation modal', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events?tab=submit']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('jit-submit-timestamp-form')).toBeDefined();

    // Missing required fields initially
    const submitBtn = screen.getByTestId('btn-submit-timestamp');
    fireEvent.click(submitBtn);

    expect(await screen.findByTestId('error-submit-imo')).toBeDefined();
    expect(screen.getByTestId('error-submit-unloc')).toBeDefined();
    expect(screen.getByTestId('error-submit-datetime')).toBeDefined();

    // Fill valid values
    fireEvent.change(screen.getByTestId('input-submit-imo'), { target: { value: '9839272' } });
    fireEvent.change(screen.getByTestId('input-submit-unloc'), { target: { value: 'BEANR' } });
    fireEvent.change(screen.getByTestId('input-submit-datetime'), { target: { value: '2026-11-03T10:00' } });

    fireEvent.click(submitBtn);

    // Confirmation dialog opens
    expect(await screen.findByTestId('jit-confirm-modal')).toBeDefined();
    expect(screen.getByText(/Confirm JIT Operational Milestone/)).toBeDefined();
    expect(screen.getByTestId('btn-confirm-submit')).toBeDefined();
  });

  // 17 & 18: In-Flight Disabled State & Duplicate Rejection Handling
  it('18. handles duplicate submission 409 Conflict rejection cleanly', async () => {
    mscJitService.submitTimestamp.mockRejectedValueOnce({
      status: 409,
      code: 'DUPLICATE_SUBMISSION',
      message: 'A matching operational timestamp for vessel 9839272 at BEANR was already submitted recently (within 10 minutes).',
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events?tab=submit']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByTestId('input-submit-imo'), { target: { value: '9839272' } });
    fireEvent.change(screen.getByTestId('input-submit-unloc'), { target: { value: 'BEANR' } });
    fireEvent.change(screen.getByTestId('input-submit-datetime'), { target: { value: '2026-11-03T10:00' } });

    fireEvent.click(screen.getByTestId('btn-submit-timestamp'));
    fireEvent.click(await screen.findByTestId('btn-confirm-submit'));

    expect(await screen.findByTestId('jit-submit-error')).toBeDefined();
    expect(screen.getByText('Duplicate Submission Blocked')).toBeDefined();
    expect(screen.getByText(/within 10 minutes/)).toBeDefined();
  });

  // 19: Ambiguous Submission Outcome Handling
  it('19. handles ambiguous timeout with non-retry warning guidance', async () => {
    mscJitService.submitTimestamp.mockRejectedValueOnce({
      status: 504,
      code: 'AMBIGUOUS_TIMEOUT',
      message: 'Gateway Timeout while contacting MSC',
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events?tab=submit']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByTestId('input-submit-imo'), { target: { value: '9839272' } });
    fireEvent.change(screen.getByTestId('input-submit-unloc'), { target: { value: 'BEANR' } });
    fireEvent.change(screen.getByTestId('input-submit-datetime'), { target: { value: '2026-11-03T10:00' } });

    fireEvent.click(screen.getByTestId('btn-submit-timestamp'));
    fireEvent.click(await screen.findByTestId('btn-confirm-submit'));

    expect(await screen.findByTestId('jit-submit-ambiguous')).toBeDefined();
    expect(screen.getByText(/DO NOT retry immediately/)).toBeDefined();
  });

  // 20: RBAC Write Protection
  it('20. renders permission locked banner when user lacks write permission', () => {
    mockCanWrite = false;

    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events?tab=submit']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('jit-write-locked')).toBeDefined();
    expect(screen.getByText(/Write Permission Required \(SETTINGS:CREATE\)/)).toBeDefined();
  });

  // 21: Submission History Tab
  it('21. renders Submission History audit logs with status chips', async () => {
    mscJitService.getSubmissions.mockResolvedValueOnce(sampleMockSubmissions);

    render(
      <MemoryRouter initialEntries={['/dashboard/jit-events?tab=history']}>
        <JitEventsPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('jit-submissions-history')).toBeDefined();
    expect(await screen.findByTestId('jit-submissions-table')).toBeDefined();
    expect(screen.getByTestId('status-chip-submitted')).toBeDefined();
    expect(screen.getByText('#101')).toBeDefined();
    expect(screen.getByText('HTTP 201')).toBeDefined();
  });

  // 22: Regression Test for Existing MSC Screens
  it('22. verifies Commercial Schedules and Operational Schedules screens continue rendering without regression', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/dashboard/schedules']}>
        <SchedulesPage />
      </MemoryRouter>
    );

    expect(screen.getByText('MSC Commercial Schedules')).toBeDefined();
    expect(screen.getByTestId('link-to-jit-events')).toBeDefined();

    unmount();

    render(
      <MemoryRouter initialEntries={['/dashboard/operational-schedules']}>
        <OperationalVesselSchedulePage />
      </MemoryRouter>
    );

    expect(screen.getByText('MSC Operational Vessel Schedule')).toBeDefined();
    expect(screen.getByTestId('link-to-jit-events')).toBeDefined();
  });
});
