import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import MscReferentialPage from '../../../pages/dashboard/Referential/MscReferentialPage';
import mscReferentialService from '../../../services/mscReferentialService';

// Default mock permissions
let mockCanRead = true;
let mockIsAdmin = true;

vi.mock('../../../context/RBACContext', () => ({
  useRBAC: () => ({
    userRole: mockIsAdmin ? 'ADMIN' : 'VIEWER',
    can: (module, action) => {
      if (module === 'SETTINGS' && action === 'READ') {
        return mockCanRead;
      }
      return true;
    },
    hasRole: (role) => {
      if (role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'CARRIER_MANAGER') {
        return mockIsAdmin;
      }
      return false;
    },
  }),
}));

// Shared mock service
const { mockRefService } = vi.hoisted(() => {
  return {
    mockRefService: {
      getEquipmentActivities: vi.fn(),
      syncEquipmentActivities: vi.fn(),
      searchVessels: vi.fn(),
      getVessel: vi.fn(),
      searchUNLocations: vi.fn(),
      getUNLocation: vi.fn(),
      searchHSCodes: vi.fn(),
      getHSCode: vi.fn(),
      getSyncStatus: vi.fn(),
      getOverviewStats: vi.fn(),
    },
  };
});

vi.mock('../../../services/mscReferentialService', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    mscReferentialService: mockRefService,
    default: mockRefService,
  };
});

// Mock Fixtures
const mockActivities = [
  {
    id: 1,
    carrier_code: 'MSC',
    activity_code: 'LOAD',
    description: 'Loaded on vessel for international transport',
    glossary: 'Physical loading of container aboard container vessel',
    event_type: 'EQUIPMENT',
    event_classifier: 'ACT',
    transport_mode: 'VESSEL',
    facility_type: 'POTE',
    equipment_status: 'LADEN',
    shipment_status: 'IN_TRANSIT',
    edi_mappings: [
      { carrierEquipmentActivityCode: 'AL', equipmentStatusCode: 'L', shipmentStatusCode: 'AE' },
      { carrierEquipmentActivityCode: 'LOAD', equipmentStatusCode: 'LADEN', shipmentStatusCode: 'OA' },
    ],
    created_at: '2026-11-04T08:00:00Z',
    updated_at: '2026-11-04T08:00:00Z',
  },
  {
    id: 2,
    carrier_code: 'MSC',
    activity_code: 'DISC',
    description: 'Discharged from ocean vessel',
    glossary: 'Container offloaded from ship to quay terminal',
    event_type: 'EQUIPMENT',
    event_classifier: 'ACT',
    transport_mode: 'VESSEL',
    facility_type: 'POTE',
    equipment_status: 'LADEN',
    shipment_status: 'ARRIVED',
    edi_mappings: [
      { carrierEquipmentActivityCode: 'UV', equipmentStatusCode: 'L', shipmentStatusCode: 'UV' },
    ],
    created_at: '2026-11-04T08:00:00Z',
    updated_at: '2026-11-04T08:00:00Z',
  },
];

const mockVessels = [
  {
    id: 101,
    carrier_code: 'MSC',
    vessel_imo_number: '9839438',
    vessel_name: 'MSC ARINA',
    vessel_call_sign: '3FGH2',
    vessel_flag: 'PA',
    status: 'ACTIVE',
    created_at: '2026-11-04T08:00:00Z',
    updated_at: '2026-11-04T08:00:00Z',
  },
  {
    id: 102,
    carrier_code: 'MSC',
    vessel_imo_number: '9857157',
    vessel_name: 'MSC GULSUN',
    vessel_call_sign: '3FRO4',
    vessel_flag: 'PA',
    status: 'ACTIVE',
    created_at: '2026-11-04T08:00:00Z',
    updated_at: '2026-11-04T08:00:00Z',
  },
];

const mockLocations = [
  {
    id: 501,
    carrier_code: 'MSC',
    un_location_code: 'USNYC',
    country_code: 'US',
    location_code: 'NYC',
    location_name: 'New York',
    status: 'AI',
    latitude: 40.7128,
    longitude: -74.006,
    created_at: '2026-11-04T08:00:00Z',
    updated_at: '2026-11-04T08:00:00Z',
  },
  {
    id: 502,
    carrier_code: 'MSC',
    un_location_code: 'NLRTM',
    country_code: 'NL',
    location_code: 'RTM',
    location_name: 'Rotterdam',
    status: 'AI',
    latitude: 51.9244,
    longitude: 4.4777,
    created_at: '2026-11-04T08:00:00Z',
    updated_at: '2026-11-04T08:00:00Z',
  },
];

const mockHSCodes = [
  {
    id: 701,
    carrier_code: 'MSC',
    hs_code: '090121',
    code_description: 'Coffee, roasted: Not decaffeinated',
    status: 'ACTIVE',
    created_at: '2026-11-04T08:00:00Z',
    updated_at: '2026-11-04T08:00:00Z',
  },
  {
    id: 702,
    carrier_code: 'MSC',
    hs_code: '850440',
    code_description: 'Static converters (e.g. rectifiers, solar inverters)',
    status: 'ACTIVE',
    created_at: '2026-11-04T08:00:00Z',
    updated_at: '2026-11-04T08:00:00Z',
  },
];

const mockOverviewStats = {
  activitiesCount: 22,
  vesselsCount: 145,
  unlocodesCount: 320,
  hsCodesCount: 512,
  syncStatus: [
    {
      id: 1,
      carrier_code: 'MSC',
      dataset_type: 'EQUIPMENT_ACTIVITIES',
      status: 'SUCCESS',
      record_count: 22,
      last_synced_at: '2026-11-04T08:00:00Z',
      last_error: null,
    },
    {
      id: 2,
      carrier_code: 'MSC',
      dataset_type: 'VESSELS',
      status: 'SUCCESS',
      record_count: 145,
      last_synced_at: '2026-11-04T07:30:00Z',
      last_error: null,
    },
    {
      id: 3,
      carrier_code: 'MSC',
      dataset_type: 'UNLOCATION_CODES',
      status: 'SUCCESS',
      record_count: 320,
      last_synced_at: '2026-11-04T07:15:00Z',
      last_error: null,
    },
    {
      id: 4,
      carrier_code: 'MSC',
      dataset_type: 'HARMONIZED_SYSTEM_CODES',
      status: 'SUCCESS',
      record_count: 512,
      last_synced_at: '2026-11-04T07:00:00Z',
      last_error: null,
    },
  ],
};

function renderPage(initialRoute = '/dashboard/referential') {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <Routes>
        <Route path="/dashboard/referential" element={<MscReferentialPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('TASK 4: MSC Referential — React Frontend Implementation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCanRead = true;
    mockIsAdmin = true;

    mockRefService.getOverviewStats.mockResolvedValue(mockOverviewStats);
    mockRefService.getEquipmentActivities.mockResolvedValue({
      items: mockActivities,
      total: mockActivities.length,
      limit: 20,
      offset: 0,
    });
    mockRefService.searchVessels.mockResolvedValue({
      items: mockVessels,
      total: mockVessels.length,
      limit: 20,
      offset: 0,
    });
    mockRefService.searchUNLocations.mockResolvedValue({
      items: mockLocations,
      total: mockLocations.length,
      limit: 20,
      offset: 0,
    });
    mockRefService.searchHSCodes.mockResolvedValue({
      items: mockHSCodes,
      total: mockHSCodes.length,
      limit: 20,
      offset: 0,
    });
    mockRefService.syncEquipmentActivities.mockResolvedValue({
      carrierCode: 'MSC',
      datasetType: 'EQUIPMENT_ACTIVITIES',
      status: 'SUCCESS',
      recordCount: 22,
      syncedAt: '2026-11-04T09:00:00Z',
      message: 'Equipment activities synchronized successfully',
    });
  });

  // 1. Header & Switcher
  it('1. renders page header, compliance badges, and 5-way navigation switcher', async () => {
    renderPage();

    expect(screen.getByTestId('msc-referential-page')).toBeInTheDocument();
    expect(screen.getByText('MSC Referential Master Data Explorer')).toBeInTheDocument();
    expect(screen.getByText('REFERENTIAL API V1.0')).toBeInTheDocument();
    expect(screen.getByText('Live Adapter Connected')).toBeInTheDocument();

    // Verify 5-way switcher buttons
    expect(screen.getByTestId('link-to-commercial-schedules')).toBeInTheDocument();
    expect(screen.getByTestId('link-to-operational-schedules')).toBeInTheDocument();
    expect(screen.getByTestId('link-to-jit-events')).toBeInTheDocument();
    expect(screen.getByTestId('link-to-contract-rates')).toBeInTheDocument();
    expect(screen.getByTestId('link-to-referential')).toHaveClass('active');
  });

  // 2. RBAC Unauthorized
  it('2. restricts access and renders unauthorized message when SETTINGS:READ is absent', async () => {
    mockCanRead = false;
    renderPage();

    expect(screen.getByTestId('ref-unauthorized')).toBeInTheDocument();
    expect(screen.getByText('Access Restricted')).toBeInTheDocument();
    expect(screen.queryByTestId('msc-referential-page')).not.toBeInTheDocument();
  });

  // 3. Overview Tab & Stats
  it('3. displays aggregate metric cards and synchronization health table on overview tab', async () => {
    renderPage('/dashboard/referential?tab=overview');

    await waitFor(() => {
      expect(mockRefService.getOverviewStats).toHaveBeenCalledTimes(1);
    });

    // Check metric cards
    expect(screen.getByTestId('metric-card-activities')).toBeInTheDocument();
    expect(screen.getByTestId('metric-card-vessels')).toBeInTheDocument();
    expect(screen.getByTestId('metric-card-unlocodes')).toBeInTheDocument();
    expect(screen.getByTestId('metric-card-hscodes')).toBeInTheDocument();

    // Check counts inside metric cards
    expect(within(screen.getByTestId('metric-card-activities')).getByText('22')).toBeInTheDocument();
    expect(within(screen.getByTestId('metric-card-vessels')).getByText('145')).toBeInTheDocument();
    expect(within(screen.getByTestId('metric-card-unlocodes')).getByText('320')).toBeInTheDocument();
    expect(within(screen.getByTestId('metric-card-hscodes')).getByText('512')).toBeInTheDocument();

    // Check sync health table
    expect(screen.getByTestId('ref-sync-table')).toBeInTheDocument();
    expect(screen.getByText('DCSA Standard & EDI legacy')).toBeInTheDocument();
  });

  // 4. Equipment Activities Explorer
  it('4. loads and renders equipment activity codes with DCSA and EDI mapping counts', async () => {
    renderPage('/dashboard/referential?tab=activities');

    await waitFor(() => {
      expect(mockRefService.getEquipmentActivities).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByTestId('equipment-activities-explorer')).toBeInTheDocument();
    expect(screen.getByTestId('activity-row-LOAD')).toBeInTheDocument();
    expect(screen.getByTestId('activity-row-DISC')).toBeInTheDocument();

    expect(screen.getByText('Loaded on vessel for international transport')).toBeInTheDocument();
    expect(screen.getByText('2 mapped')).toBeInTheDocument();
  });

  // 5. Expandable Nested EDI Mappings
  it('5. expands nested EDI mappings row on toggle click without losing details', async () => {
    renderPage('/dashboard/referential?tab=activities');

    await waitFor(() => {
      expect(screen.getByTestId('toggle-expand-LOAD')).toBeInTheDocument();
    });

    // Click expand
    fireEvent.click(screen.getByTestId('toggle-expand-LOAD'));

    expect(screen.getByTestId('edi-panel-LOAD')).toBeInTheDocument();
    expect(screen.getByText('Nested EDI Mappings for LOAD')).toBeInTheDocument();
    expect(screen.getByText('AL')).toBeInTheDocument();
  });

  // 6. Search and Filter Activities
  it('6. triggers filtered query when searching equipment activities by keyword and status', async () => {
    renderPage('/dashboard/referential?tab=activities');

    await waitFor(() => {
      expect(screen.getByTestId('input-activity-search')).toBeInTheDocument();
    });

    const searchInput = screen.getByTestId('input-activity-search');
    fireEvent.change(searchInput, { target: { value: 'Discharge' } });

    const selectStatus = screen.getByTestId('select-equipment-status');
    fireEvent.change(selectStatus, { target: { value: 'LADEN' } });

    // Submit form
    fireEvent.submit(searchInput.closest('form'));

    await waitFor(() => {
      expect(mockRefService.getEquipmentActivities).toHaveBeenCalledWith(
        expect.objectContaining({
          search: 'Discharge',
          equipmentStatus: 'LADEN',
        })
      );
    });
  });

  // 7. Activity Administrative Sync Trigger
  it('7. allows admin user to trigger equipment activity catalog synchronization', async () => {
    mockIsAdmin = true;
    renderPage('/dashboard/referential?tab=activities');

    await waitFor(() => {
      expect(screen.getByTestId('btn-sync-activities')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('btn-sync-activities'));

    await waitFor(() => {
      expect(mockRefService.syncEquipmentActivities).toHaveBeenCalledTimes(1);
    });

    expect(await screen.findByText(/Successfully synchronized 22 equipment activities/)).toBeInTheDocument();
  });

  // 8. Non-Admin Cannot See Sync Button
  it('8. hides catalog synchronization trigger button for viewers without admin rights', async () => {
    mockIsAdmin = false;
    renderPage('/dashboard/referential?tab=activities');

    await waitFor(() => {
      expect(screen.getByTestId('equipment-activities-explorer')).toBeInTheDocument();
    });

    expect(screen.queryByTestId('btn-sync-activities')).not.toBeInTheDocument();
  });

  // 9. Vessels Explorer
  it('9. searches vessel fleet records and allows copy of IMO identifier', async () => {
    renderPage('/dashboard/referential?tab=vessels');

    await waitFor(() => {
      expect(mockRefService.searchVessels).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByTestId('vessels-explorer')).toBeInTheDocument();
    expect(screen.getByText('MSC ARINA')).toBeInTheDocument();
    expect(screen.getByText('MSC GULSUN')).toBeInTheDocument();

    // Verify copy button
    const copyBtn = screen.getByTestId('btn-copy-imo-9839438');
    expect(copyBtn).toBeInTheDocument();
    fireEvent.click(copyBtn);
  });

  // 10. Live Lookup Toggle in Vessels
  it('10. passes liveLookup flag when enabled in vessel fleet search', async () => {
    renderPage('/dashboard/referential?tab=vessels');

    await waitFor(() => {
      expect(screen.getByTestId('toggle-live-vessel-lookup')).toBeInTheDocument();
    });

    const toggle = screen.getByTestId('toggle-live-vessel-lookup');
    fireEvent.click(toggle);

    const searchInput = screen.getByTestId('input-vessel-search');
    fireEvent.change(searchInput, { target: { value: 'ARINA' } });
    fireEvent.submit(searchInput.closest('form'));

    await waitFor(() => {
      expect(mockRefService.searchVessels).toHaveBeenCalledWith(
        expect.objectContaining({
          search: 'ARINA',
          liveLookup: true,
        })
      );
    });
  });

  // 11. UN/LOCODE Explorer & Country Filter
  it('11. searches UN/LOCODE locations and filters by country code', async () => {
    renderPage('/dashboard/referential?tab=unlocodes');

    await waitFor(() => {
      expect(mockRefService.searchUNLocations).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByTestId('unlocations-explorer')).toBeInTheDocument();
    expect(screen.getByText('New York')).toBeInTheDocument();
    expect(screen.getByText('Rotterdam')).toBeInTheDocument();

    const countryInput = screen.getByTestId('input-country-filter');
    fireEvent.change(countryInput, { target: { value: 'US' } });
    fireEvent.submit(countryInput.closest('form'));

    await waitFor(() => {
      expect(mockRefService.searchUNLocations).toHaveBeenCalledWith(
        expect.objectContaining({
          countryCode: 'US',
        })
      );
    });
  });

  // 12. Harmonized System Codes Explorer
  it('12. displays HS tariff codes and breaks down chapter and heading levels', async () => {
    renderPage('/dashboard/referential?tab=hscodes');

    await waitFor(() => {
      expect(mockRefService.searchHSCodes).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByTestId('hscodes-explorer')).toBeInTheDocument();
    expect(screen.getByText('0901.21')).toBeInTheDocument();
    expect(screen.getByText('Ch. 09')).toBeInTheDocument();
    expect(screen.getByText('0901')).toBeInTheDocument();
    expect(screen.getByText('Coffee, roasted: Not decaffeinated')).toBeInTheDocument();
  });

  // 13. Detail Drawer Inspection
  it('13. opens detail slide-out drawer on inspect click with complete attribute grid', async () => {
    renderPage('/dashboard/referential?tab=activities');

    await waitFor(() => {
      expect(screen.getByTestId('btn-inspect-LOAD')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('btn-inspect-LOAD'));

    expect(screen.getByTestId('ref-detail-drawer')).toBeInTheDocument();
    expect(within(screen.getByTestId('ref-detail-drawer')).getByText('Activity: LOAD')).toBeInTheDocument();
    expect(within(screen.getByTestId('ref-detail-drawer')).getByText('DCSA Event Type')).toBeInTheDocument();
    expect(screen.getByTestId('ref-copy-json')).toBeInTheDocument();

    // Close drawer
    fireEvent.click(screen.getByTestId('ref-drawer-close'));
    expect(screen.queryByTestId('ref-detail-drawer')).not.toBeInTheDocument();
  });

  // 14. Error State Handling
  it('14. displays informative error banner when carrier service rejects search request', async () => {
    mockRefService.getEquipmentActivities.mockRejectedValueOnce(
      new Error('Carrier APIM gateway timed out')
    );
    renderPage('/dashboard/referential?tab=activities');

    expect(await screen.findByTestId('activities-error-banner')).toBeInTheDocument();
    expect(screen.getByText('Carrier APIM gateway timed out')).toBeInTheDocument();
  });

  // 15. Tab Switching and URL Synchronization
  it('15. switches tabs smoothly and updates active navigation state', async () => {
    renderPage('/dashboard/referential');

    const tabVessels = screen.getByTestId('tab-vessels');
    fireEvent.click(tabVessels);

    await waitFor(() => {
      expect(screen.getByTestId('vessels-explorer')).toBeInTheDocument();
    });

    const tabHSCodes = screen.getByTestId('tab-hscodes');
    fireEvent.click(tabHSCodes);

    await waitFor(() => {
      expect(screen.getByTestId('hscodes-explorer')).toBeInTheDocument();
    });
  });
});
