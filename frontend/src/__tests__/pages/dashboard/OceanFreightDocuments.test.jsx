import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import ShippingInstructionsModal from '../../../pages/dashboard/Documents/components/ShippingInstructionsModal';
import HouseBillOfLadingModal from '../../../pages/dashboard/Documents/components/HouseBillOfLadingModal';
import ArrivalNoticeModal from '../../../pages/dashboard/Documents/components/ArrivalNoticeModal';
import DeliveryOrderModal from '../../../pages/dashboard/Documents/components/DeliveryOrderModal';
import DocumentDetailsModal from '../../../pages/dashboard/Documents/DocumentDetailsModal';
import { RBACContext } from '../../../context/RBACContext';
import { generateLogisticsDocumentPdf } from '../../../pages/dashboard/Documents/utils/logisticsDocumentPdfGenerator';

// Mock API
vi.mock('../../../services/api', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ success: true, data: [] }),
    post: vi.fn().mockResolvedValue({ success: true, data: { id: 999 } }),
    delete: vi.fn().mockResolvedValue({ success: true }),
  },
}));

// Mock PDF generator
vi.mock('../../../pages/dashboard/Documents/utils/logisticsDocumentPdfGenerator', () => ({
  generateLogisticsDocumentPdf: vi.fn(),
  buildLogisticsDocumentPdfBlob: vi.fn().mockReturnValue(new Blob(['mock-pdf'], { type: 'application/pdf' })),
}));

const mockForwarderRbac = {
  roleName: 'SUPER_ADMIN',
  hasRole: (r) => r === 'SUPER_ADMIN',
  hasAnyRole: (roles) => roles.includes('SUPER_ADMIN'),
  can: () => true,
};

const mockCustomerRbac = {
  roleName: 'SHIPPER',
  hasRole: (r) => r === 'SHIPPER',
  hasAnyRole: (roles) => roles.includes('SHIPPER'),
  can: () => false,
};

describe('Ocean Freight Document Workflows & CMA CGM Security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // 1. SHIPPING INSTRUCTIONS
  describe('Shipping Instructions (SI) Workflow', () => {
    it('renders SI modal and captures carrier booking details', () => {
      render(
        <RBACContext.Provider value={mockForwarderRbac}>
          <ShippingInstructionsModal
            isOpen={true}
            onClose={vi.fn()}
            initialData={{
              booking_reference: 'BKG-2026-9810',
              carrier_name: 'CMA CGM Group',
              vessel_name: 'CMA CGM Antoine de Saint Exupery',
            }}
          />
        </RBACContext.Provider>
      );

      expect(screen.getByText('Shipping Instructions (SI)')).toBeInTheDocument();
      expect(screen.getByDisplayValue('BKG-2026-9810')).toBeInTheDocument();
      expect(screen.getByDisplayValue('CMA CGM Group')).toBeInTheDocument();
    });

    it('validates mandatory fields when submitting to carrier', async () => {
      render(
        <RBACContext.Provider value={mockForwarderRbac}>
          <ShippingInstructionsModal
            isOpen={true}
            onClose={vi.fn()}
            initialData={{
              booking_reference: '',
              shipper_name: '',
              consignee_name: '',
            }}
          />
        </RBACContext.Provider>
      );

      const submitBtn = screen.getByText('Submit to Carrier');
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(screen.getByText(/Carrier validation failed/i)).toBeInTheDocument();
      });
    });

    it('allows saving draft and triggers PDF generation', async () => {
      const onSavedMock = vi.fn();

      render(
        <RBACContext.Provider value={mockForwarderRbac}>
          <ShippingInstructionsModal
            isOpen={true}
            onClose={vi.fn()}
            initialData={{
              booking_reference: 'BKG-2026-9810',
              carrier_name: 'CMA CGM Group',
            }}
            onSaved={onSavedMock}
          />
        </RBACContext.Provider>
      );

      const saveDraftBtn = screen.getByText('Save Draft');
      fireEvent.click(saveDraftBtn);

      await waitFor(() => {
        expect(screen.getByText(/Shipping instructions draft saved/i)).toBeInTheDocument();
      });

      const downloadPdfBtn = screen.getByText('Download PDF');
      fireEvent.click(downloadPdfBtn);
      expect(generateLogisticsDocumentPdf).toHaveBeenCalledWith(
        expect.objectContaining({ doc_type: 'SHIPPING_INSTRUCTIONS' }),
        'download'
      );
    });
  });

  // 2. HOUSE BILL OF LADING
  describe('House Bill of Lading (HBL) Workflow', () => {
    it('renders HBL modal with forwarder issuance authorization', () => {
      render(
        <RBACContext.Provider value={mockForwarderRbac}>
          <HouseBillOfLadingModal
            isOpen={true}
            onClose={vi.fn()}
            initialData={{
              hbl_number: 'HBL-2026-001',
              related_mbl: 'CMDU981044200',
              shipper_name: 'ABC Exports Pvt. Ltd.',
            }}
          />
        </RBACContext.Provider>
      );

      expect(screen.getByText('House Bill of Lading (HBL)')).toBeInTheDocument();
      expect(screen.getByDisplayValue('HBL-2026-001')).toBeInTheDocument();
      expect(screen.getByDisplayValue('CMDU981044200')).toBeInTheDocument();
      expect(screen.getByText('Issue House Bill of Lading')).toBeEnabled();
    });

    it('issues HBL under forwarder authority when required fields are populated', async () => {
      const onSavedMock = vi.fn();

      render(
        <RBACContext.Provider value={mockForwarderRbac}>
          <HouseBillOfLadingModal
            isOpen={true}
            onClose={vi.fn()}
            initialData={{
              hbl_number: 'HBL-2026-001',
              shipper_name: 'ABC Exports Pvt. Ltd.',
              consignee_name: 'Global Imports GmbH',
              port_of_loading: 'Gothenburg, Sweden',
              port_of_discharge: 'Singapore',
              packages_count: '12 cartons',
              goods_description: 'Industrial machinery',
              gross_weight: '942 kg',
            }}
            onSaved={onSavedMock}
          />
        </RBACContext.Provider>
      );

      const issueBtn = screen.getByText('Issue House Bill of Lading');
      fireEvent.click(issueBtn);

      await waitFor(() => {
        expect(screen.getByText(/officially issued under forwarder authority/i)).toBeInTheDocument();
      });
    });
  });

  // 3. ARRIVAL NOTICE
  describe('Arrival Notice Workflow', () => {
    it('calculates itemized destination charges and flags carrier confirmed ETA', async () => {
      render(
        <RBACContext.Provider value={mockForwarderRbac}>
          <ArrivalNoticeModal
            isOpen={true}
            onClose={vi.fn()}
            initialData={{
              document_number: 'AN-2026-001',
              port_of_discharge: 'Singapore Port Terminal',
              carrier_confirmed: true,
              destination_charges: [
                { description: 'Destination handling', currency: 'USD', amount: 280.00, payable_to: 'Terminal Operator' },
                { description: 'Documentation fee', currency: 'USD', amount: 75.00, payable_to: 'Authorized Agent' },
              ],
            }}
          />
        </RBACContext.Provider>
      );

      expect(screen.getByText('Arrival Notice')).toBeInTheDocument();
      expect(screen.getByText('Carrier Confirmed')).toBeInTheDocument();
      expect(screen.getByText('USD 355.00')).toBeInTheDocument();
    });
  });

  // 4. DELIVERY ORDER
  describe('Delivery Order Workflow', () => {
    it('allows authorized operations staff to authorize cargo release', async () => {
      render(
        <RBACContext.Provider value={mockForwarderRbac}>
          <DeliveryOrderModal
            isOpen={true}
            onClose={vi.fn()}
            initialData={{
              document_number: 'DO-2026-001',
              shipment_number: 'SH-2026-9810',
              release_valid_until: '2026-12-31',
              port_terminal: 'Singapore Container Terminal Quay 4',
              container_number: 'CMAU8219401',
              consignee_name: 'Global Imports GmbH',
            }}
          />
        </RBACContext.Provider>
      );

      expect(screen.getByText('Delivery Order (DO)')).toBeInTheDocument();
      const authBtn = screen.getByText('Authorize Cargo Release');
      expect(authBtn).toBeEnabled();

      fireEvent.click(authBtn);

      await waitFor(() => {
        expect(screen.getByText(/officially AUTHORIZED for cargo release/i)).toBeInTheDocument();
      });
    });
  });

  // 5. CMA CGM MBL ACCESS RESTRICTIONS
  describe('CMA CGM Master Bill of Lading (MBL) RBAC Restrictions', () => {
    const mblDoc = {
      id: 511,
      document_number: 'MBL-CMDU-99220011',
      doc_type: 'MBL',
      title: 'CMA CGM Master Bill of Lading (CMDU99220011)',
      file_name: 'CMA_CGM_Master_Bill_of_Lading_CMDU99220011.pdf',
      file_size: 254800,
      status: 'VERIFIED',
    };

    it('blocks customer / shipper roles from downloading restricted MBL and shows security warning', () => {
      render(
        <BrowserRouter>
          <RBACContext.Provider value={mockCustomerRbac}>
            <DocumentDetailsModal
              isOpen={true}
              onClose={vi.fn()}
              document={mblDoc}
            />
          </RBACContext.Provider>
        </BrowserRouter>
      );

      // Warning banner displayed
      expect(screen.getByTestId('mbl-access-restricted-banner')).toBeInTheDocument();
      expect(screen.getByText(/Access Restricted — CMA CGM & Ocean Carrier Confidentiality/i)).toBeInTheDocument();

      // Download and View buttons disabled
      const downloadBtn = screen.getByText('Download File');
      expect(downloadBtn).toBeDisabled();

      const viewBtn = screen.getByText(/View file/);
      expect(viewBtn).toBeDisabled();
    });

    it('allows forwarder operations staff to view and download MBL archive copy', () => {
      render(
        <BrowserRouter>
          <RBACContext.Provider value={mockForwarderRbac}>
            <DocumentDetailsModal
              isOpen={true}
              onClose={vi.fn()}
              document={mblDoc}
            />
          </RBACContext.Provider>
        </BrowserRouter>
      );

      // No restriction warning for forwarders
      expect(screen.queryByTestId('mbl-access-restricted-banner')).not.toBeInTheDocument();
      expect(screen.getByText(/Carrier-Issued Master B\/L Copy/i)).toBeInTheDocument();

      // Download and View buttons are active
      const downloadBtn = screen.getByText('Download File');
      expect(downloadBtn).not.toBeDisabled();

      const viewBtn = screen.getByText(/View file/);
      expect(viewBtn).not.toBeDisabled();
    });
  });
});
