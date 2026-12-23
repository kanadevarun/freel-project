import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MscContractRatesPage from '../../../pages/dashboard/ContractRates/MscContractRatesPage';
import { oneContractRatesService } from '../../../services/oneContractRatesService';
import { RBACContext } from '../../../context/RBACContext';

// Mock oneContractRatesService
vi.mock('../../../services/oneContractRatesService', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    oneContractRatesService: {
      searchRates: vi.fn(),
      listSavedRates: vi.fn(),
      getRateById: vi.fn(),
      getRatesByInquiry: vi.fn(),
    },
  };
});

// Mock react-hot-toast
vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock useNavigate
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const mockOneRateResponse = {
  result: {
    contents: [
      [
        {
          contract: {
            contractNumber: 'CON-ONE-2026-PAC',
            contractCustomerName: 'Acme Shipping Ltd',
            carrierName: 'Ocean Network Express',
            carrierCode: 'ONEY',
            amendment: 1,
            contractEffectiveDate: '2026-11-01',
            contractExpirationDate: '2026-12-31',
            namedAccountCustomer: 'Apex Retail',
          },
          route: {
            placeOfReceipt: 'SGSIN',
            delivery: 'USLAX',
            receiveTerm: 'CY',
            deliveryTerm: 'CY',
            transitTime: 14,
            routeNote: 'Transpacific Express direct',
          },
          rate: [
            {
              ratingUnit: 'D2',
              oceanFreight: 1850.0,
              oftCurrency: 'USD',
              freightTerm: 'P',
              rateEffectiveDate: '2026-11-01',
              rateExpirationDate: '2026-12-31',
              surcharges: [
                {
                  chargeCode: 'BAF',
                  chargeName: 'Bunker Adjustment Factor',
                  amount: 250.0,
                  currency: 'USD',
                  ratingUnit: 'BX',
                  inclusiveFlag: 'Y',
                  originDestinationFlag: 'F',
                },
                {
                  chargeCode: 'THC',
                  chargeName: 'Terminal Handling Origin',
                  amount: 140.0,
                  currency: 'SGD',
                  ratingUnit: 'BX',
                  inclusiveFlag: 'N',
                  originDestinationFlag: 'O',
                },
                {
                  chargeCode: 'DOC',
                  chargeName: 'Documentation Fee',
                  amount: 50.0,
                  currency: 'USD',
                  ratingUnit: 'BL',
                  inclusiveFlag: 'N',
                  originDestinationFlag: 'F',
                },
              ],
              arbitraries: [
                {
                  arbitraryType: 'ORIGIN',
                  locationCode: 'SGSIN',
                  transportMode: 'TRUCK',
                  amount: 80.0,
                  currency: 'SGD',
                },
              ],
            },
            {
              ratingUnit: 'D4',
              oceanFreight: 2400.0,
              oftCurrency: 'USD',
              freightTerm: 'P',
              rateEffectiveDate: '2026-11-01',
              rateExpirationDate: '2026-12-31',
              surcharges: [
                {
                  chargeCode: 'BAF',
                  chargeName: 'Bunker Adjustment Factor',
                  amount: 350.0,
                  currency: 'USD',
                  ratingUnit: 'BX',
                  inclusiveFlag: 'Y',
                  originDestinationFlag: 'F',
                },
                {
                  chargeCode: 'THC',
                  chargeName: 'Terminal Handling Origin',
                  amount: 200.0,
                  currency: 'SGD',
                  ratingUnit: 'BX',
                  inclusiveFlag: 'N',
                  originDestinationFlag: 'O',
                },
              ],
            },
            {
              ratingUnit: 'D5',
              oceanFreight: 2550.0,
              oftCurrency: 'USD',
              freightTerm: 'P',
              rateEffectiveDate: '2026-11-01',
              rateExpirationDate: '2026-12-31',
              surcharges: [],
            },
          ],
          demurrageDetention: [
            {
              bound: 'Origin',
              freeTimeDays: 7,
              source: 'Contract',
              calculationType: 'Calendar Days',
              commodityName: 'General Cargo',
            },
            {
              bound: 'Destination',
              freeTimeDays: 10,
              source: 'Tariff',
              calculationType: 'Calendar Days',
              commodityName: 'General Cargo',
            },
          ],
        },
      ],
    ],
  },
  savedRecords: [
    {
      rate: {
        id: 88,
        contract_number: 'CON-ONE-2026-PAC',
        place_of_receipt: 'SGSIN',
        place_of_delivery: 'USLAX',
      },
    },
  ],
};

const mockSavedRatesList = {
  items: [
    {
      rate: {
        id: 101,
        contract_number: 'CON-ONE-2026-PAC',
        customer_name: 'Acme Shipping Ltd',
        amendment: 1,
        place_of_receipt: 'SGSIN',
        place_of_delivery: 'USLAX',
        receive_term: 'CY',
        delivery_term: 'CY',
        cargo_type: 'GC',
        effective_date: '2026-11-01',
        expiration_date: '2026-12-31',
        created_at: '2026-11-06T12:00:00Z',
      },
      details: [
        {
          detail: {
            id: 201,
            container_size: 'D2',
            ocean_freight: 1850.0,
            currency: 'USD',
            freight_term: 'P',
          },
          charges: [
            {
              charge_code: 'BAF',
              charge_name: 'Bunker Adjustment Factor',
              amount: 250.0,
              currency: 'USD',
              rating_unit: 'BX',
              inclusive_flag: 'Y',
              origin_destination_flag: 'F',
            },
          ],
        },
        {
          detail: {
            id: 202,
            container_size: 'D4',
            ocean_freight: 2400.0,
            currency: 'USD',
            freight_term: 'P',
          },
          charges: [],
        },
      ],
    },
  ],
  total: 1,
  limit: 15,
  offset: 0,
};

function renderOneContractRates(initialRoute = '/dashboard/contract-rates?carrier=one', permissions = ['SETTINGS:READ']) {
  const rbacValue = {
    can: (resource, action) => {
      if (resource === 'SETTINGS' && action === 'READ') {
        return permissions.includes('SETTINGS:READ');
      }
      return false;
    },
    user: { id: 1, name: 'Operations User', role: 'ADMIN' },
  };

  return render(
    <RBACContext.Provider value={rbacValue}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <Routes>
          <Route path="/dashboard/contract-rates" element={<MscContractRatesPage />} />
          <Route path="/dashboard/one-contract-rates" element={<MscContractRatesPage defaultCarrier="one" />} />
        </Routes>
      </MemoryRouter>
    </RBACContext.Provider>
  );
}

describe('ONE Contract Rates — Frontend Integration & Procurement Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    oneContractRatesService.listSavedRates.mockResolvedValue(mockSavedRatesList);
  });

  it('1. renders ONE Contract Rates interface when carrier=one', () => {
    renderOneContractRates();

    expect(screen.getByTestId('one-contract-rates-page')).toBeInTheDocument();
    expect(screen.getByText('ONE Contract Rate Explorer')).toBeInTheDocument();
    expect(screen.getByText('OCEAN NETWORK EXPRESS (ONE)')).toBeInTheDocument();
    expect(screen.getByText('CONTRACT RATE API V1.3.0')).toBeInTheDocument();
    expect(screen.getByTestId('carrier-select-one')).toHaveClass('active');
    expect(screen.getByTestId('one-contract-rates-search-form')).toBeInTheDocument();
  });

  it('2. supports carrier switching between MSC and ONE', async () => {
    renderOneContractRates('/dashboard/contract-rates?carrier=msc');

    // Initially in MSC mode
    expect(screen.getByTestId('msc-contract-rates-page')).toBeInTheDocument();
    expect(screen.getByText('MSC Contract Rate Explorer')).toBeInTheDocument();

    // Click ONE carrier pill
    fireEvent.click(screen.getByTestId('carrier-select-one'));

    // Switches to ONE mode
    expect(screen.getByTestId('one-contract-rates-page')).toBeInTheDocument();
    expect(screen.getByText('ONE Contract Rate Explorer')).toBeInTheDocument();
    expect(screen.getByTestId('one-contract-rates-search-form')).toBeInTheDocument();
  });

  it('3. validates mandatory fields and prevents submission with missing inputs', async () => {
    renderOneContractRates();

    // Click Query with empty inputs
    fireEvent.click(screen.getByTestId('one-btn-submit'));

    expect(screen.getByTestId('error-porCode')).toHaveTextContent('Place of Receipt (UN/LOCODE) is mandatory');
    expect(screen.getByTestId('error-delCode')).toHaveTextContent('Place of Delivery (UN/LOCODE) is mandatory');
    expect(oneContractRatesService.searchRates).not.toHaveBeenCalled();
  });

  it('4. populates verified sample via "Fill Verified Sample" button', async () => {
    renderOneContractRates();

    const sampleBtn = screen.getByTestId('one-btn-sample');
    fireEvent.click(sampleBtn);

    const porInput = screen.getByTestId('one-input-por');
    const delInput = screen.getByTestId('one-input-del');
    const effInput = screen.getByTestId('one-input-effective-date');

    expect(porInput).toHaveValue('SGSIN');
    expect(delInput).toHaveValue('USLAX');
    expect(effInput).toHaveValue('2026-11-06');
  });

  it('5. executes rate inquiry and renders container size matrix and ocean freight', async () => {
    oneContractRatesService.searchRates.mockResolvedValueOnce(mockOneRateResponse);

    renderOneContractRates();

    // Fill sample and submit
    fireEvent.click(screen.getByTestId('one-btn-sample'));
    fireEvent.click(screen.getByTestId('one-btn-submit'));

    await waitFor(() => {
      expect(oneContractRatesService.searchRates).toHaveBeenCalled();
    });

    // Check results view
    expect(screen.getByTestId('one-contract-rate-results')).toBeInTheDocument();
    expect(screen.getByTestId('one-contract-number')).toHaveTextContent('CON-ONE-2026-PAC');
    expect(screen.getByText('14 Days Transit')).toBeInTheDocument();

    // Check container size options rendered
    expect(screen.getByTestId('one-matrix-item-D2')).toBeInTheDocument();
    expect(screen.getByTestId('one-matrix-item-D4')).toBeInTheDocument();
    expect(screen.getByTestId('one-matrix-item-D5')).toBeInTheDocument();

    // Verify ocean freight price
    expect(screen.getByText('1,850.00')).toBeInTheDocument();
  });

  it('6. calculates and displays inclusive and subject-to surcharge pill counts', async () => {
    oneContractRatesService.searchRates.mockResolvedValueOnce(mockOneRateResponse);

    renderOneContractRates();

    fireEvent.click(screen.getByTestId('one-btn-sample'));
    fireEvent.click(screen.getByTestId('one-btn-submit'));

    await waitFor(() => {
      expect(screen.getByTestId('one-contract-rate-results')).toBeInTheDocument();
    });

    // D2 has 1 inclusive (BAF) and 2 subject-to (THC, DOC)
    expect(screen.getAllByText('1 Inc').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('2 Subj')).toBeInTheDocument();
  });

  it('7. displays Demurrage & Detention free time concessions', async () => {
    oneContractRatesService.searchRates.mockResolvedValueOnce(mockOneRateResponse);

    renderOneContractRates();

    fireEvent.click(screen.getByTestId('one-btn-sample'));
    fireEvent.click(screen.getByTestId('one-btn-submit'));

    await waitFor(() => {
      expect(screen.getByTestId('one-freetime-summary')).toBeInTheDocument();
    });

    expect(screen.getByText('7 Free Days')).toBeInTheDocument();
    expect(screen.getByText('(Contract)')).toBeInTheDocument();
    expect(screen.getByText('10 Free Days')).toBeInTheDocument();
    expect(screen.getByText('(Tariff)')).toBeInTheDocument();
  });

  it('8. opens detail drawer to inspect granular surcharges, inclusive badges, and arbitraries', async () => {
    oneContractRatesService.searchRates.mockResolvedValueOnce(mockOneRateResponse);

    renderOneContractRates();

    fireEvent.click(screen.getByTestId('one-btn-sample'));
    fireEvent.click(screen.getByTestId('one-btn-submit'));

    await waitFor(() => {
      expect(screen.getByTestId('btn-view-rate-breakdown')).toBeInTheDocument();
    });

    // Open Drawer
    fireEvent.click(screen.getByTestId('btn-view-rate-breakdown'));

    expect(screen.getByTestId('one-rate-detail-drawer')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-contract-title')).toHaveTextContent('CON-ONE-2026-PAC');

    // Base Ocean Freight
    expect(screen.getByTestId('drawer-oft-amount')).toHaveTextContent('USD 1,850.00');

    // Arbitraries
    expect(screen.getByTestId('drawer-arbitraries-section')).toBeInTheDocument();
    expect(screen.getByText('Inland Haulage Arbitraries (1)')).toBeInTheDocument();

    // Surcharges Table
    expect(screen.getByTestId('drawer-surcharges-section')).toBeInTheDocument();
    expect(screen.getByTestId('badge-inclusive-BAF')).toBeInTheDocument();
    expect(screen.getByTestId('badge-subject-to-THC')).toBeInTheDocument();

    // Currency independence note
    expect(screen.getByText(/Accounting Standard:/i)).toBeInTheDocument();

    // Surcharge Filter Toggle
    fireEvent.click(screen.getByTestId('filter-surcharges-inclusive'));
    expect(screen.getByTestId('surcharge-row-BAF')).toBeInTheDocument();
    expect(screen.queryByTestId('surcharge-row-THC')).not.toBeInTheDocument();

    // Close Drawer
    fireEvent.click(screen.getByTestId('btn-close-drawer'));
    expect(screen.queryByTestId('one-rate-detail-drawer')).not.toBeInTheDocument();
  });

  it('9. initiates RFQ procurement handoff with prefilled corridor and rate details', async () => {
    oneContractRatesService.searchRates.mockResolvedValueOnce(mockOneRateResponse);

    renderOneContractRates();

    fireEvent.click(screen.getByTestId('one-btn-sample'));
    fireEvent.click(screen.getByTestId('one-btn-submit'));

    await waitFor(() => {
      expect(screen.getByTestId('btn-use-rate-rfq')).toBeInTheDocument();
    });

    // Click Use Rate in RFQ
    fireEvent.click(screen.getByTestId('btn-use-rate-rfq'));

    expect(mockNavigate).toHaveBeenCalledWith(
      expect.stringContaining('/dashboard/rfqs?prefillRate=true&carrier=ONEY&carrier_name=Ocean+Network+Express+%28ONE%29&origin=SGSIN')
    );
  });

  it('10. lists saved ONE rates in Saved Offers & Audit tab with filters and inspection', async () => {
    renderOneContractRates();

    // Switch to Saved tab
    fireEvent.click(screen.getByTestId('tab-saved-offers'));

    await waitFor(() => {
      expect(oneContractRatesService.listSavedRates).toHaveBeenCalled();
    });

    expect(screen.getByTestId('one-saved-rates-table')).toBeInTheDocument();
    expect(screen.getByText('CON-ONE-2026-PAC')).toBeInTheDocument();
    expect(screen.getByTestId('btn-inspect-101')).toBeInTheDocument();

    // Click Inspect to open drawer
    fireEvent.click(screen.getByTestId('btn-inspect-101'));
    expect(screen.getByTestId('one-rate-detail-drawer')).toBeInTheDocument();

    // Close drawer
    fireEvent.click(screen.getByTestId('btn-drawer-cancel'));
    expect(screen.queryByTestId('one-rate-detail-drawer')).not.toBeInTheDocument();

    // Click RFQ button on saved row
    fireEvent.click(screen.getByTestId('btn-rfq-101'));
    expect(mockNavigate).toHaveBeenCalledWith(
      expect.stringContaining('/dashboard/rfqs?prefillRate=true&carrier=ONEY')
    );
  });

  it('11. handles 401 authentication failure with credentials guidance', async () => {
    oneContractRatesService.searchRates.mockRejectedValueOnce({
      status: 401,
      code: 'CARRIER_AUTH_FAILED',
      message: 'ONE API key invalid',
    });

    renderOneContractRates();

    fireEvent.click(screen.getByTestId('one-btn-sample'));
    fireEvent.click(screen.getByTestId('one-btn-submit'));

    await waitFor(() => {
      expect(screen.getByTestId('one-search-error')).toBeInTheDocument();
    });

    expect(screen.getByText(/ONE API authentication failed/i)).toBeInTheDocument();
  });

  it('12. handles 404 not found corridor alert', async () => {
    oneContractRatesService.searchRates.mockRejectedValueOnce({
      status: 404,
      code: 'CARRIER_NOT_FOUND',
      message: 'No rates found',
    });

    renderOneContractRates();

    fireEvent.click(screen.getByTestId('one-btn-sample'));
    fireEvent.click(screen.getByTestId('one-btn-submit'));

    await waitFor(() => {
      expect(screen.getByTestId('one-search-error')).toBeInTheDocument();
    });

    expect(screen.getByText(/No active ONE contract rates found/i)).toBeInTheDocument();
  });

  it('13. restricts access when user lacks SETTINGS:READ permission', () => {
    renderOneContractRates('/dashboard/contract-rates?carrier=one', []);

    expect(screen.getByTestId('cr-unauthorized')).toBeInTheDocument();
    expect(screen.getByText('Access Restricted')).toBeInTheDocument();
    expect(screen.queryByTestId('one-contract-rates-search-form')).not.toBeInTheDocument();
  });
});
