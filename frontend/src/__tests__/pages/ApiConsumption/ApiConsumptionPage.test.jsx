import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ApiConsumptionPage from '../../../pages/dashboard/ApiConsumption/ApiConsumptionPage';
import carrierConsumptionService from '../../../services/carrierConsumptionService';

// Default mock permissions
let mockCanRead = true;
let mockIsAdmin = true;

vi.mock('../../../context/RBACContext', () => ({
  useRBAC: () => ({
    userRole: mockIsAdmin ? 'ADMIN' : 'CUSTOMER',
    can: (module, action) => {
      if (module === 'SETTINGS' && action === 'READ') {
        return mockCanRead;
      }
      return false;
    },
    hasRole: (role) => {
      if (role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'CARRIER_MANAGER' || role === 'OWNER') {
        return mockIsAdmin;
      }
      return false;
    },
  }),
}));

// Shared mock service
const { mockConsumptionService } = vi.hoisted(() => {
  return {
    mockConsumptionService: {
      getOverview: vi.fn(),
      getCarrierConsumption: vi.fn(),
      getAPIBreakdown: vi.fn(),
      getSyncStatus: vi.fn(),
      syncCarrier: vi.fn(),
    },
  };
});

vi.mock('../../../services/carrierConsumptionService', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    carrierConsumptionService: mockConsumptionService,
    default: mockConsumptionService,
  };
});

// Mock Fixtures
const mockOverviewData = {
  period: 'CURRENT_MONTH',
  start_date: '2026-11-01',
  end_date: '2026-11-04',
  total_requests: 132,
  successful_requests: 94,
  failed_requests: 38,
  success_percentage: 71.21,
  carrier_count: 2,
  carriers: [
    {
      carrier_code: 'MSC',
      carrier_scac: 'MSCU',
      reporting_source: 'PROVIDER_REPORTED',
      total_requests: 100,
      successful_requests: 90,
      failed_requests: 10,
      success_percentage: 90.0,
      client_id: 'msc-apim-prod-client-01',
      caller: 'LogisticsHQ SuperPortal Gateway',
    },
    {
      carrier_code: 'MAERSK',
      carrier_scac: 'MAEU',
      reporting_source: 'OBSERVED_INTERNAL',
      total_requests: 32,
      successful_requests: 4,
      failed_requests: 28,
      success_percentage: 12.5,
      client_id: null,
      caller: 'Internal Sync Dispatcher',
    },
  ],
};

const mockAPIBreakdownData = {
  period: 'CURRENT_MONTH',
  total_apis: 3,
  items: [
    {
      carrier_code: 'MSC',
      api_name: 'Tracking API',
      endpoint_path: '/v2/events',
      environment: 'PRODUCTION',
      request_count: 60,
      success_count: 55,
      failure_count: 5,
      success_percentage: 91.67,
      avg_latency_ms: 310,
      p95_latency_ms: 520,
      last_status_code: 200,
    },
    {
      carrier_code: 'MSC',
      api_name: 'Booking API',
      endpoint_path: '/v2/bookings',
      environment: 'PRODUCTION',
      request_count: 40,
      success_count: 35,
      failure_count: 5,
      success_percentage: 87.5,
      avg_latency_ms: 412,
      p95_latency_ms: 680,
      last_status_code: 200,
    },
    {
      carrier_code: 'MAERSK',
      api_name: 'Track & Trace API',
      endpoint_path: '/maersk/v1/events',
      environment: 'PRODUCTION',
      request_count: 32,
      success_count: 4,
      failure_count: 28,
      success_percentage: 12.5,
      avg_latency_ms: 540,
      p95_latency_ms: 890,
      last_status_code: 503,
    },
  ],
};

const mockSyncStatusData = [
  {
    id: 1,
    org_id: 100,
    carrier_code: 'MSC',
    period: 'CURRENT_MONTH',
    status: 'SUCCESS',
    record_count: 2,
    last_synced_at: '2026-11-04T05:58:12Z',
    last_error: null,
  },
  {
    id: 2,
    org_id: 100,
    carrier_code: 'MAERSK',
    period: 'CURRENT_MONTH',
    status: 'SUCCESS',
    record_count: 1,
    last_synced_at: '2026-11-04T05:58:12Z',
    last_error: null,
  },
];

function renderApiConsumptionPage(initialUrl = '/dashboard/api-consumption') {
  return render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <Routes>
        <Route path="/dashboard/api-consumption" element={<ApiConsumptionPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('TASK 4: API Consumption — SuperPortal Frontend Implementation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCanRead = true;
    mockIsAdmin = true;

    mockConsumptionService.getOverview.mockResolvedValue(mockOverviewData);
    mockConsumptionService.getAPIBreakdown.mockResolvedValue(mockAPIBreakdownData);
    mockConsumptionService.getSyncStatus.mockResolvedValue(mockSyncStatusData);
    mockConsumptionService.syncCarrier.mockResolvedValue({
      carrier_code: 'MSC',
      status: 'SUCCESS',
      record_count: 2,
      message: 'Synchronized successfully',
    });
    mockConsumptionService.getCarrierConsumption.mockResolvedValue({
      ...mockOverviewData.carriers[0],
      apis: mockAPIBreakdownData.items.filter((i) => i.carrier_code === 'MSC'),
    });
  });

  // 1. Navigation, Title & Header Badges
  it('1. renders page header, compliance badges, and section navigation tabs', async () => {
    renderApiConsumptionPage();

    await waitFor(() => {
      expect(screen.getByText('Carrier API Consumption')).toBeInTheDocument();
    });

    expect(screen.getByText('SuperPortal Administration')).toBeInTheDocument();
    expect(screen.getByText('Carrier Independent')).toBeInTheDocument();
    expect(screen.getByText('Telemetry & Quotas')).toBeInTheDocument();

    // Section Switcher Tabs
    expect(screen.getByTestId('section-tab-overview')).toBeInTheDocument();
    expect(screen.getByTestId('section-tab-carriers')).toBeInTheDocument();
    expect(screen.getByTestId('section-tab-apis')).toBeInTheDocument();
    expect(screen.getByTestId('section-tab-charts')).toBeInTheDocument();
  });

  // 2. Security & RBAC Boundary
  it('2. restricts access and renders unauthorized message when non-admin accesses page', async () => {
    mockCanRead = false;
    mockIsAdmin = false;

    renderApiConsumptionPage();

    await waitFor(() => {
      expect(screen.getByTestId('consumption-unauthorized')).toBeInTheDocument();
    });

    expect(screen.getByText('Administrative Access Restricted')).toBeInTheDocument();
    expect(screen.getByText(/Required Role: SUPER_ADMIN, ADMIN, or CARRIER_MANAGER/)).toBeInTheDocument();
    expect(mockConsumptionService.getOverview).not.toHaveBeenCalled();
  });

  // 3. Top 4 KPI Metric Cards
  it('3. displays 4 top KPI cards with accurate values and strict percentage calculations', async () => {
    renderApiConsumptionPage();

    await waitFor(() => {
      expect(screen.getByTestId('consumption-kpi-grid')).toBeInTheDocument();
    });

    // KPI 1: Total Requests
    const kpiTotal = screen.getByTestId('kpi-total-requests');
    expect(within(kpiTotal).getByText('132')).toBeInTheDocument();
    expect(within(kpiTotal).getByText('2 Carriers Monitored')).toBeInTheDocument();

    // KPI 2: Successful Requests
    const kpiSuccess = screen.getByTestId('kpi-successful-requests');
    expect(within(kpiSuccess).getByText('94')).toBeInTheDocument();

    // KPI 3: Failed Requests
    const kpiFailed = screen.getByTestId('kpi-failed-requests');
    expect(within(kpiFailed).getByText('38')).toBeInTheDocument();

    // KPI 4: Success Rate (71.21%, not naive average)
    const kpiRate = screen.getByTestId('kpi-success-rate');
    expect(within(kpiRate).getByText('71.21%')).toBeInTheDocument();
    expect(within(kpiRate).getByText(/Error: 28.79%/)).toBeInTheDocument();
  });

  // 4. Carrier-Wise Consumption Table & Source Distinction
  it('4. displays carrier-wise consumption and clearly distinguishes provider-reported from observed', async () => {
    renderApiConsumptionPage();

    await waitFor(() => {
      expect(screen.getByTestId('carrier-consumption-table')).toBeInTheDocument();
    });

    // MSC Row (Provider Reported)
    const mscRow = screen.getByTestId('carrier-row-msc');
    expect(within(mscRow).getAllByText('MSC').length).toBeGreaterThan(0);
    expect(within(mscRow).getByText('MSCU')).toBeInTheDocument();
    expect(within(mscRow).getByText('Provider Reported')).toBeInTheDocument();
    expect(within(mscRow).getByText('100')).toBeInTheDocument();
    expect(within(mscRow).getByText('90')).toBeInTheDocument();
    expect(within(mscRow).getByText('90.0%')).toBeInTheDocument();

    // Maersk Row (LogisticsHQ Observed)
    const maerskRow = screen.getByTestId('carrier-row-maersk');
    expect(within(maerskRow).getAllByText('MAERSK').length).toBeGreaterThan(0);
    expect(within(maerskRow).getByText('MAEU')).toBeInTheDocument();
    expect(within(maerskRow).getByText('LogisticsHQ Observed')).toBeInTheDocument();
    expect(within(maerskRow).getByText('32')).toBeInTheDocument();
    expect(within(maerskRow).getByText('12.5%')).toBeInTheDocument();
  });

  // 5. API-Level Breakdown & Search Filtering
  it('5. renders API endpoint breakdown and filters rows by search keyword input', async () => {
    renderApiConsumptionPage();

    await waitFor(() => {
      expect(screen.getByTestId('api-breakdown-card')).toBeInTheDocument();
    });

    // 3 API rows initially
    expect(screen.getByText('Tracking API')).toBeInTheDocument();
    expect(screen.getByText('Booking API')).toBeInTheDocument();
    expect(screen.getByText('Track & Trace API')).toBeInTheDocument();

    // Search for "Booking"
    const searchInput = screen.getByTestId('api-search-input');
    fireEvent.change(searchInput, { target: { value: 'Booking' } });

    expect(screen.getByText('Booking API')).toBeInTheDocument();
    expect(screen.queryByText('Tracking API')).not.toBeInTheDocument();
  });

  // 6. Predefined Period Selection
  it('6. switches period tabs and triggers backend queries with updated parameters', async () => {
    renderApiConsumptionPage();

    await waitFor(() => {
      expect(screen.getByTestId('period-tab-today')).toBeInTheDocument();
    });

    // Click "Today" period tab
    const todayTab = screen.getByTestId('period-tab-today');
    fireEvent.click(todayTab);

    await waitFor(() => {
      expect(mockConsumptionService.getOverview).toHaveBeenCalledWith(
        expect.objectContaining({ period: 'TODAY' })
      );
    });
  });

  // 7. Custom Date Range Picker & Validation
  it('7. renders custom date range picker and validates that start date cannot be later than end date', async () => {
    renderApiConsumptionPage();

    await waitFor(() => {
      expect(screen.getByTestId('period-tab-custom')).toBeInTheDocument();
    });

    // Switch to Custom Range
    const customTab = screen.getByTestId('period-tab-custom');
    fireEvent.click(customTab);

    // Custom date picker appears
    expect(screen.getByTestId('custom-date-picker')).toBeInTheDocument();

    // Provide invalid date range (start > end)
    const startInput = screen.getByTestId('start-date-input');
    const endInput = screen.getByTestId('end-date-input');
    const applyBtn = screen.getByTestId('apply-custom-dates-btn');

    fireEvent.change(startInput, { target: { value: '2026-11-10' } });
    fireEvent.change(endInput, { target: { value: '2026-11-05' } });
    fireEvent.click(applyBtn);

    // Validation alert shown
    expect(screen.getByTestId('date-validation-error')).toBeInTheDocument();
    expect(screen.getByText('Start date cannot be later than end date.')).toBeInTheDocument();
  });

  // 8. On-Demand Carrier Sync Trigger
  it('8. triggers on-demand synchronization when admin clicks sync button on carrier row', async () => {
    renderApiConsumptionPage();

    await waitFor(() => {
      expect(screen.getByTestId('sync-btn-msc')).toBeInTheDocument();
    });

    const syncBtn = screen.getByTestId('sync-btn-msc');
    fireEvent.click(syncBtn);

    await waitFor(() => {
      expect(mockConsumptionService.syncCarrier).toHaveBeenCalledWith(
        'MSC',
        expect.objectContaining({ period: 'CURRENT_MONTH' })
      );
    });
  });

  // 9. Carrier Detail Drawer & Sensitive Identifiers Protection
  it('9. opens detail slide-out drawer on inspect click and allows toggling sensitive identifiers', async () => {
    renderApiConsumptionPage();

    await waitFor(() => {
      expect(screen.getByTestId('inspect-btn-msc')).toBeInTheDocument();
    });

    const inspectBtn = screen.getByTestId('inspect-btn-msc');
    fireEvent.click(inspectBtn);

    // Drawer opens
    await waitFor(() => {
      expect(screen.getByTestId('carrier-detail-drawer')).toBeInTheDocument();
    });

    expect(screen.getByText('MSC Carrier Details')).toBeInTheDocument();

    // Sensitive identifiers masked by default
    expect(screen.getAllByText('••••••••••••••••••••••••').length).toBeGreaterThan(0);

    // Toggle reveal button
    const revealBtn = screen.getByTestId('toggle-sensitive-btn');
    fireEvent.click(revealBtn);

    expect(screen.getByText('msc-apim-prod-client-01')).toBeInTheDocument();

    // Close drawer
    const closeBtn = screen.getByTestId('drawer-close-btn');
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByTestId('carrier-detail-drawer')).not.toBeInTheDocument();
    });
  });

  // 10. Empty State Rendering
  it('10. renders clear empty state when no carrier consumption data is available', async () => {
    mockConsumptionService.getOverview.mockResolvedValue({
      period: 'CURRENT_MONTH',
      total_requests: 0,
      successful_requests: 0,
      failed_requests: 0,
      success_percentage: 0,
      carrier_count: 0,
      carriers: [],
    });

    renderApiConsumptionPage();

    await waitFor(() => {
      expect(screen.getByTestId('carrier-table-empty')).toBeInTheDocument();
    });

    expect(screen.getByText('No Carrier Consumption Data Available')).toBeInTheDocument();
  });

  // 11. Backend Error Handling with Retry
  it('11. displays informative error banner when backend service fails and allows retry', async () => {
    mockConsumptionService.getOverview.mockRejectedValueOnce(
      new Error('Carrier APIM reporting gateway timed out')
    );

    renderApiConsumptionPage();

    await waitFor(() => {
      expect(screen.getByTestId('consumption-error-banner')).toBeInTheDocument();
    });

    expect(screen.getByText('Carrier APIM reporting gateway timed out')).toBeInTheDocument();

    // Click retry
    mockConsumptionService.getOverview.mockResolvedValueOnce(mockOverviewData);
    const retryBtn = screen.getByText('Retry');
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.queryByTestId('consumption-error-banner')).not.toBeInTheDocument();
      expect(screen.getByTestId('consumption-kpi-grid')).toBeInTheDocument();
    });
  });

  // 12. Tab Switcher Navigation
  it('12. switches view tabs smoothly and renders dedicated sections', async () => {
    renderApiConsumptionPage();

    await waitFor(() => {
      expect(screen.getByTestId('section-tab-apis')).toBeInTheDocument();
    });

    // Switch to "API-Level Breakdown" tab
    const apisTab = screen.getByTestId('section-tab-apis');
    fireEvent.click(apisTab);

    expect(screen.getByTestId('api-breakdown-card')).toBeInTheDocument();
    expect(screen.queryByTestId('carrier-consumption-table')).not.toBeInTheDocument();

    // Switch to "Visualizations" tab
    const chartsTab = screen.getByTestId('section-tab-charts');
    fireEvent.click(chartsTab);

    expect(screen.getByTestId('consumption-charts-grid')).toBeInTheDocument();
  });
});
