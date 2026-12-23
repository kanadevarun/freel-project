import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import MscContractRatesPage from '../../../pages/dashboard/ContractRates/MscContractRatesPage';
import mscContractRatesService from '../../../services/mscContractRatesService';

// Default mock permissions
let mockCanRead = true;

vi.mock('../../../context/RBACContext', () => ({
  useRBAC: () => ({
    userRole: 'ADMIN',
    can: (module, action) => {
      if (module === 'SETTINGS' && action === 'READ') {
        return mockCanRead;
      }
      return true;
    },
    hasRole: () => true,
  }),
}));

// Shared mock service hoisted
const { mockRatesService } = vi.hoisted(() => {
  return {
    mockRatesService: {
      searchRates: vi.fn(),
      listSavedOffers: vi.fn(),
      getOfferById: vi.fn(),
      listOfferVersions: vi.fn(),
    },
  };
});

vi.mock('../../../services/mscContractRatesService', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    mscContractRatesService: mockRatesService,
    default: mockRatesService,
  };
});

// Sample Verified Swagger Offer Fixture
const sampleOffer = {
  Reference: 'FYKWYM47X.00004',
  Version: 2,
  ExternalReference: 'Mock Data-Contract Rate Integration',
  RateCardType: 'SVC',
  TariffTier: null,
  ShipmentTerms: 'CY/CY',
  OriginShipmentMethod: 'FCL',
  DestinationShipmentMethod: 'FCL',
  OriginModeOfTransport: 'VESSEL',
  DestinationModeOfTransport: 'VESSEL',
  QuoteExpirationDate: '2026-12-31T23:59:59Z',
  ValidFrom: '2026-01-01T00:00:00Z',
  ValidTo: '2026-12-31T23:59:59Z',
  FrtAmount: 1850.0,
  FrtAmountWithInvoicedAllIn: 1850.0,
  TotalAmountPerBillOfLading: 70.0,
  TotalAmountPerEquipment: 1850.0,
  FrtCurrency: 'USD',
  MinWeight: 5000,
  MaxWeight: 28000,
  WeightUnit: 'KGM',
  RateHolders: [
    { MscCode: 'MSC12345', Code: 'MSC12345', Name: 'Apex Global Logistics Corp' },
    { MscCode: 'MSCGBL99', Code: 'MSCGBL99', Name: 'European Forwarding Partner' },
  ],
  NacCodes: [
    {
      RateHolders: [{ MscCode: 'MSC12345', Name: 'Apex Global Logistics Corp' }],
      Baskets: [
        {
          NacCode: 'NAC-EUR-ASIA-01',
          NamedAccounts: [{ MscCode: 'MSC12345', Name: 'Apex Global Logistics Corp' }],
        },
      ],
    },
  ],
  PortsOfLoading: [{ UnCode: 'GBFXT' }],
  PortsOfDischarge: [{ UnCode: 'MYPKG' }],
  Origins: [{ UnCode: 'GBFXT', LocationName: 'Felixstowe' }],
  Destinations: [{ UnCode: 'MYPKG', LocationName: 'Port Klang' }],
  OriginDryPorts: [],
  DestinationDryports: [],
  ContainerSpecifications: [
    { ContainerSizeTypeId: 1, IsNonOperatingReefer: false, SizeAndType: '40DV' },
    { ContainerSizeTypeId: 2, IsNonOperatingReefer: false, SizeAndType: '40HC' },
    { ContainerSizeTypeId: 3, IsNonOperatingReefer: true, SizeAndType: '40RF' },
  ],
  ContainerIsEmpty: false,
  ContainerIsShipperOwned: false,
  CargoIsDangerous: false,
  CommodityHarmonizedSystemCodes: [{ NomenclatureCode: '847130' }],
  DangerousCargoSubstances: [],
  DangerousCargoClass: [],
  AccessorialCharges: [
    {
      Code: 'CSF',
      LongDisplayName: 'Carrier Security Fee',
      Group: 'SECURITY',
      Applicability: 'AtOrigin',
      ApplicabilityToFreightAmount: 'SubjectTo',
      IsInvoicedAsAllIn: false,
      IsLocal: false,
      IsPaidWithFreight: true,
      IsWaived: false,
      IsVatos: false,
      VisibleOnManifest: true,
      HasRemainingConditions: false,
      Rates: [
        {
          Amount: 13.0,
          CalculationMethod: {
            Amount: 13.0,
            CalculationMethodDescription: 'Per Container Fixed Fee',
            ChargeLevel: 'Equipment',
            Currency: 'GBP',
            Type: 'FixedAmount',
          },
          ValidFrom: '2026-01-01',
          ValidTo: '2026-12-31',
        },
      ],
    },
    {
      Code: 'DRT',
      LongDisplayName: 'Destination Terminal Handling Charge',
      Group: 'TERMINAL',
      Applicability: 'AtDestination',
      ApplicabilityToFreightAmount: 'SubjectTo',
      IsInvoicedAsAllIn: false,
      IsLocal: true,
      IsPaidWithFreight: false,
      IsWaived: false,
      IsVatos: false,
      VisibleOnManifest: true,
      HasRemainingConditions: true,
      RemainingConditions: {
        WeightUnit: 'KGM',
        MinWeight: 0,
        MaxWeight: 30000,
        ElectronicBillOfLading: true,
      },
      Rates: [
        {
          Amount: 165.0,
          CalculationMethod: {
            Amount: 165.0,
            CalculationMethodDescription: 'Per Container Terminal Handling',
            ChargeLevel: 'Equipment',
            Currency: 'USD',
            Type: 'FixedAmount',
          },
          ValidFrom: '2026-01-01',
          ValidTo: '2026-06-30',
        },
        {
          Amount: 175.0,
          CalculationMethod: {
            Amount: 175.0,
            CalculationMethodDescription: 'Per Container Terminal Handling (H2 Tier)',
            ChargeLevel: 'Equipment',
            Currency: 'USD',
            Type: 'FixedAmount',
          },
          ValidFrom: '2026-07-01',
          ValidTo: '2026-12-31',
        },
      ],
    },
    {
      Code: 'DOC',
      LongDisplayName: 'Documentation Fee',
      Group: 'DOCUMENTATION',
      Applicability: 'AsFreight',
      ApplicabilityToFreightAmount: 'SubjectTo',
      IsInvoicedAsAllIn: false,
      IsLocal: false,
      IsPaidWithFreight: true,
      IsWaived: false,
      IsVatos: false,
      VisibleOnManifest: false,
      HasRemainingConditions: false,
      Rates: [
        {
          Amount: 55.0,
          CalculationMethod: {
            Amount: 55.0,
            CalculationMethodDescription: 'Per Bill of Lading',
            ChargeLevel: 'BillOfLading',
            Currency: 'GBP',
            Type: 'FixedAmount',
          },
          ValidFrom: '2026-01-01',
          ValidTo: '2026-12-31',
        },
      ],
    },
    {
      Code: 'BRC',
      LongDisplayName: 'Bunker Recovery Charge',
      Group: 'BUNKER',
      Applicability: 'AsFreight',
      ApplicabilityToFreightAmount: 'InclusiveOf',
      IsInvoicedAsAllIn: true,
      IsLocal: false,
      IsPaidWithFreight: true,
      IsWaived: false,
      IsVatos: true,
      VisibleOnManifest: true,
      HasRemainingConditions: false,
      Rates: [
        {
          Amount: 220.0,
          CalculationMethod: {
            Amount: 220.0,
            CalculationMethodDescription: 'Quarterly Bunker Adjustment Factor',
            ChargeLevel: 'Equipment',
            Currency: 'USD',
            Type: 'FixedAmount',
          },
          ValidFrom: '2026-01-01',
          ValidTo: '2026-12-31',
        },
      ],
    },
  ],
};

function renderPage(initialRoute = '/dashboard/contract-rates') {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <Routes>
        <Route path="/dashboard/contract-rates" element={<MscContractRatesPage />} />
        <Route path="/dashboard/schedules" element={<div>Commercial Schedules Screen</div>} />
        <Route path="/dashboard/operational-schedules" element={<div>Operational Schedules Screen</div>} />
        <Route path="/dashboard/jit-events" element={<div>JIT Port Calls Screen</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('TASK 4: MSC Contract Rates — React Frontend Implementation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCanRead = true;

    // Default mock responses
    mockRatesService.searchRates.mockResolvedValue({
      result: {
        is_array: false,
        offers_count: 1,
        offer: sampleOffer,
        offers: [sampleOffer],
      },
      savedRecord: {
        id: 1,
        offer_reference: 'FYKWYM47X.00004',
        version: 2,
      },
    });

    mockRatesService.listSavedOffers.mockResolvedValue({
      items: [
        {
          id: 1,
          offer_reference: 'FYKWYM47X.00004',
          version: 2,
          rate_holder_code: 'MSC12345',
          origin_port: 'GBFXT',
          destination_port: 'MYPKG',
          freight_amount: 1850.0,
          freight_currency: 'USD',
          valid_from: '2026-01-01T00:00:00Z',
          valid_to: '2026-12-31T23:59:59Z',
          created_at: '2026-11-03T14:00:00Z',
        },
      ],
      total: 1,
      limit: 10,
      offset: 0,
    });

    mockRatesService.getOfferById.mockResolvedValue({
      offer: {
        id: 1,
        offer_reference: 'FYKWYM47X.00004',
        version: 2,
        rate_holder_code: 'MSC12345',
        origin_port: 'GBFXT',
        destination_port: 'MYPKG',
        freight_amount: 1850.0,
        freight_currency: 'USD',
        valid_from: '2026-01-01T00:00:00Z',
        valid_to: '2026-12-31T23:59:59Z',
      },
      charges: [
        {
          id: 501,
          charge_code: 'CSF',
          charge_name: 'Carrier Security Fee',
          amount: 13.0,
          currency: 'GBP',
          charge_level: 'Equipment',
        },
      ],
    });

    mockRatesService.listOfferVersions.mockResolvedValue([
      {
        id: 102,
        offer_reference: 'FYKWYM47X.00004',
        version: 2,
        freight_amount: 1850.0,
        freight_currency: 'USD',
        created_at: '2026-11-03T14:00:00Z',
      },
      {
        id: 101,
        offer_reference: 'FYKWYM47X.00004',
        version: 1,
        freight_amount: 1750.0,
        freight_currency: 'USD',
        created_at: '2025-06-01T10:00:00Z',
      },
    ]);
  });

  // ── 1. Page Header & Navigation ───────────────────────────────────────────
  it('1. renders page header, compliance badges, and navigation switcher', () => {
    renderPage();

    expect(screen.getByText('MSC Contract Rate Explorer')).toBeInTheDocument();
    expect(screen.getByText('MSC MEDITERRANEAN SHIPPING COMPANY')).toBeInTheDocument();
    expect(screen.getByText('RATE INTEGRATION API V1.0')).toBeInTheDocument();
    expect(screen.getByText(/Live Adapter Connected/i)).toBeInTheDocument();

    // Verify navigation switcher links
    expect(screen.getByTestId('link-to-commercial-schedules')).toBeInTheDocument();
    expect(screen.getByTestId('link-to-operational-schedules')).toBeInTheDocument();
    expect(screen.getByTestId('link-to-jit-events')).toBeInTheDocument();
    expect(screen.getByTestId('link-to-contract-rates')).toBeInTheDocument();
  });

  // ── 2. Search Form Required Validation ────────────────────────────────────
  it('2. validates mandatory search fields and displays inline validation errors', async () => {
    renderPage();

    const submitBtn = screen.getByTestId('btn-submit-search');
    fireEvent.click(submitBtn);

    // Assert validation errors appear
    expect(await screen.findByTestId('error-offer-reference')).toHaveTextContent('Offer Reference is required.');
    expect(await screen.findByTestId('error-rate-holder-code')).toHaveTextContent('Rate Holder Code is required.');
    expect(mockRatesService.searchRates).not.toHaveBeenCalled();
  });

  // ── 3. Quick Preset Button ────────────────────────────────────────────────
  it('3. populates verified Swagger example contract via preset button', async () => {
    renderPage();

    const presetBtn = screen.getByTestId('btn-fill-example');
    fireEvent.click(presetBtn);

    const inputRef = screen.getByTestId('input-offer-reference');
    const inputHolder = screen.getByTestId('input-rate-holder-code');
    const inputReason = screen.getByTestId('input-reason');

    expect(inputRef.value).toBe('FYKWYM47X.00004');
    expect(inputHolder.value).toBe('MSC12345');
    expect(inputReason.value).toBe('RateInquiry');
  });

  // ── 4. Whitespace Trimming & Successful Search ────────────────────────────
  it('4. trims whitespace from parameters and submits successful inquiry', async () => {
    renderPage();

    fireEvent.change(screen.getByTestId('input-offer-reference'), { target: { value: '  FYKWYM47X.00004   ' } });
    fireEvent.change(screen.getByTestId('input-rate-holder-code'), { target: { value: '  MSC12345 ' } });
    fireEvent.change(screen.getByTestId('input-reason'), { target: { value: '  RateInquiry  ' } });

    fireEvent.click(screen.getByTestId('btn-submit-search'));

    await waitFor(() => {
      expect(mockRatesService.searchRates).toHaveBeenCalledWith({
        offer_reference: 'FYKWYM47X.00004',
        rate_holder_code: 'MSC12345',
        reason: 'RateInquiry',
        persist: true,
        bypass_cache: false,
      });
    });

    // Verify contract overview card is displayed
    expect(await screen.findByTestId('contract-overview-card')).toBeInTheDocument();
    expect(screen.getByTestId('badge-offer-reference')).toHaveTextContent('REF: FYKWYM47X.00004');
    expect(screen.getByTestId('badge-offer-version')).toHaveTextContent('v2');
  });

  // ── 5. Contract Overview UI Inspection ────────────────────────────────────
  it('5. displays contract header, validity interval, rate holders, and NAC baskets', async () => {
    renderPage();

    fireEvent.click(screen.getByTestId('btn-fill-example'));
    fireEvent.click(screen.getByTestId('btn-submit-search'));

    expect(await screen.findByTestId('contract-overview-card')).toBeInTheDocument();
    expect(screen.getByTestId('meta-external-reference')).toHaveTextContent('Mock Data-Contract Rate Integration');
    expect(screen.getByTestId('meta-shipment-terms')).toHaveTextContent('CY/CY');

    // Rate holders
    expect(screen.getByTestId('rate-holders-list')).toBeInTheDocument();
    expect(screen.getAllByText('Apex Global Logistics Corp').length).toBeGreaterThan(0);
    expect(screen.getByText('European Forwarding Partner')).toBeInTheDocument();

    // NAC baskets
    expect(screen.getByTestId('nac-codes-list')).toBeInTheDocument();
    expect(screen.getByText('NAC-EUR-ASIA-01')).toBeInTheDocument();
  });

  // ── 6. Route Applicability UI ─────────────────────────────────────────────
  it('6. displays Ports of Loading (POL), Ports of Discharge (POD), and trade lanes', async () => {
    renderPage();

    fireEvent.click(screen.getByTestId('btn-fill-example'));
    fireEvent.click(screen.getByTestId('btn-submit-search'));

    expect(await screen.findByTestId('route-applicability-section')).toBeInTheDocument();
    expect(screen.getByTestId('pol-badge-0')).toHaveTextContent('GBFXT');
    expect(screen.getByTestId('pod-badge-0')).toHaveTextContent('MYPKG');
    expect(screen.getByText('(Felixstowe)')).toBeInTheDocument();
    expect(screen.getByText('(Port Klang)')).toBeInTheDocument();
  });

  // ── 7. Equipment and Cargo UI ─────────────────────────────────────────────
  it('7. displays container equipment specs, NOR flags, and commodity HS codes', async () => {
    renderPage();

    fireEvent.click(screen.getByTestId('btn-fill-example'));
    fireEvent.click(screen.getByTestId('btn-submit-search'));

    expect(await screen.findByTestId('equipment-cargo-section')).toBeInTheDocument();
    expect(screen.getByText('40DV')).toBeInTheDocument();
    expect(screen.getByText('40HC')).toBeInTheDocument();
    expect(screen.getByText('40RF')).toBeInTheDocument();
    expect(screen.getByText('Non-Operating Reefer (NOR)')).toBeInTheDocument();
    expect(screen.getByTestId('badge-general-cargo')).toHaveTextContent('GENERAL MERCHANDISE');
    expect(screen.getByTestId('hs-code-0')).toHaveTextContent('HS 847130');
  });

  // ── 8. Freight Amount Presentation (Multi-Currency Safety) ─────────────────
  it('8. renders ocean freight amounts with explicit currency and weight boundaries', async () => {
    renderPage();

    fireEvent.click(screen.getByTestId('btn-fill-example'));
    fireEvent.click(screen.getByTestId('btn-submit-search'));

    expect(await screen.findByTestId('freight-amount-section')).toBeInTheDocument();
    expect(screen.getByTestId('amount-base-freight')).toHaveTextContent('USD 1,850.00');
    expect(screen.getByTestId('amount-all-in-freight')).toHaveTextContent('USD 1,850.00');
    expect(screen.getByTestId('amount-per-bl')).toHaveTextContent('USD 70.00');
    expect(screen.getByTestId('multi-currency-notice')).toBeInTheDocument();
  });

  // ── 9. Accessorial Charges Explorer Accordions & Multi-Currency ───────────
  it('9. expands accessorial charge cards and displays rates in native currencies', async () => {
    renderPage();

    fireEvent.click(screen.getByTestId('btn-fill-example'));
    fireEvent.click(screen.getByTestId('btn-submit-search'));

    expect(await screen.findByTestId('accessorial-charges-explorer')).toBeInTheDocument();
    expect(screen.getByTestId('charges-count-badge')).toHaveTextContent('TOTAL CHARGES: 4');
    expect(screen.getByTestId('distinct-currencies-badge')).toHaveTextContent('CURRENCIES: GBP, USD');

    // Click to expand Destination Terminal Handling Charge (DRT)
    const drtCard = screen.getByTestId('charge-card-DRT');
    fireEvent.click(within(drtCard).getByText('Destination Terminal Handling Charge'));

    // Assert body opened
    expect(await screen.findByTestId('charge-body-DRT')).toBeInTheDocument();
    expect(screen.getByText('Per Container Terminal Handling (H2 Tier)')).toBeInTheDocument();
    expect(screen.getAllByText('USD 165.00').length).toBeGreaterThan(0);
    expect(screen.getByText('USD 175.00')).toBeInTheDocument();
    expect(screen.getByTestId('conditions-DRT')).toBeInTheDocument();
    expect(screen.getByText('Electronic B/L Required:')).toBeInTheDocument();
  });

  // ── 10. Accessorial Charges Filtering ─────────────────────────────────────
  it('10. filters accessorial charges by code and applicability toggle', async () => {
    renderPage();

    fireEvent.click(screen.getByTestId('btn-fill-example'));
    fireEvent.click(screen.getByTestId('btn-submit-search'));

    await screen.findByTestId('accessorial-charges-explorer');

    // Search filter
    const filterInput = screen.getByTestId('input-charges-filter');
    fireEvent.change(filterInput, { target: { value: 'CSF' } });

    expect(screen.getByTestId('charge-card-CSF')).toBeInTheDocument();
    expect(screen.queryByTestId('charge-card-DRT')).not.toBeInTheDocument();

    // Reset and filter by destination applicability
    fireEvent.change(filterInput, { target: { value: '' } });
    fireEvent.click(screen.getByTestId('filter-app-AtDestination'));

    expect(screen.getByTestId('charge-card-DRT')).toBeInTheDocument();
    expect(screen.queryByTestId('charge-card-CSF')).not.toBeInTheDocument();
  });

  // ── 11. Error Handling: 400 Bad Request ────────────────────────────────────
  it('11. displays informative alert on 400 validation error', async () => {
    mockRatesService.searchRates.mockRejectedValue({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: 'MSC contract rate query validation failed',
    });

    renderPage();
    fireEvent.click(screen.getByTestId('btn-fill-example'));
    fireEvent.click(screen.getByTestId('btn-submit-search'));

    expect(await screen.findByTestId('cr-search-error')).toBeInTheDocument();
    expect(screen.getByText(/MSC contract rate query validation failed/i)).toBeInTheDocument();
  });

  // ── 12. Error Handling: 401 Authentication Failure ────────────────────────
  it('12. displays credentials guidance alert on 401 authentication failure', async () => {
    mockRatesService.searchRates.mockRejectedValue({
      status: 401,
      code: 'CARRIER_AUTH_FAILED',
      message: 'MSC authentication failed',
    });

    renderPage();
    fireEvent.click(screen.getByTestId('btn-fill-example'));
    fireEvent.click(screen.getByTestId('btn-submit-search'));

    expect(await screen.findByTestId('cr-search-error')).toBeInTheDocument();
    expect(screen.getByText(/MSC APIM authentication failed/i)).toBeInTheDocument();
  });

  // ── 13. Error Handling: 404 Offer Not Found ───────────────────────────────
  it('13. displays not found alert when offer reference does not exist', async () => {
    mockRatesService.searchRates.mockRejectedValue({
      status: 404,
      code: 'CARRIER_NOT_FOUND',
      message: 'Offer reference not found',
    });

    renderPage();
    fireEvent.click(screen.getByTestId('btn-fill-example'));
    fireEvent.click(screen.getByTestId('btn-submit-search'));

    expect(await screen.findByTestId('cr-search-error')).toBeInTheDocument();
    expect(screen.getByText(/No active MSC contract offer found matching reference/i)).toBeInTheDocument();
  });

  // ── 14. Error Handling: 429 Rate Limited ──────────────────────────────────
  it('14. displays rate limited alert on 429 backoff condition', async () => {
    mockRatesService.searchRates.mockRejectedValue({
      status: 429,
      code: 'CARRIER_RATE_LIMITED',
      message: 'Rate limit exceeded',
    });

    renderPage();
    fireEvent.click(screen.getByTestId('btn-fill-example'));
    fireEvent.click(screen.getByTestId('btn-submit-search'));

    expect(await screen.findByTestId('cr-search-error')).toBeInTheDocument();
    expect(screen.getByText(/MSC rate inquiry limit exceeded/i)).toBeInTheDocument();
  });

  // ── 15. Saved Offers Tab & Detail Drawer ──────────────────────────────────
  it('15. lists saved offers and opens detail drawer with child accessorial charges', async () => {
    renderPage();

    // Switch to Saved tab
    fireEvent.click(screen.getByTestId('tab-saved-offers'));

    expect(await screen.findByTestId('saved-offers-table')).toBeInTheDocument();
    expect(screen.getByTestId('row-ref-1')).toHaveTextContent('FYKWYM47X.00004');

    // Click inspect offer
    fireEvent.click(screen.getByTestId('btn-inspect-offer-1'));

    expect(await screen.findByTestId('offer-detail-drawer')).toBeInTheDocument();
    expect(screen.getByText('Carrier Security Fee')).toBeInTheDocument();
    expect(screen.getByText('GBP 13.00')).toBeInTheDocument();

    // Close drawer
    fireEvent.click(screen.getByTestId('btn-close-detail-drawer'));
    expect(screen.queryByTestId('offer-detail-drawer')).not.toBeInTheDocument();
  });

  // ── 16. Version History Drawer ────────────────────────────────────────────
  it('16. opens version history drawer and displays revision timeline', async () => {
    renderPage();

    fireEvent.click(screen.getByTestId('tab-saved-offers'));
    await screen.findByTestId('saved-offers-table');

    // Click versions button
    fireEvent.click(screen.getByTestId('btn-versions-offer-1'));

    expect(await screen.findByTestId('offer-version-drawer')).toBeInTheDocument();
    expect(screen.getByTestId('version-item-2')).toBeInTheDocument();
    expect(screen.getByTestId('version-item-1')).toBeInTheDocument();

    // Close version drawer
    fireEvent.click(screen.getByTestId('btn-close-version-drawer'));
    expect(screen.queryByTestId('offer-version-drawer')).not.toBeInTheDocument();
  });

  // ── 17. RBAC Access Control ───────────────────────────────────────────────
  it('17. restricts access when user lacks SETTINGS:READ permission', () => {
    mockCanRead = false;
    renderPage();

    expect(screen.getByTestId('cr-unauthorized')).toBeInTheDocument();
    expect(screen.getByText('Access Restricted')).toBeInTheDocument();
    expect(screen.queryByTestId('msc-contract-rates-search-form')).not.toBeInTheDocument();
  });
});
