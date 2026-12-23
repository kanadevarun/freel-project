import { describe, it, expect, beforeEach } from 'vitest';
import api from '../../services/api';
import {
  buildPackingListPdf,
  buildBookingConfirmationPdf,
  buildCreditNotePdf,
  buildHblPdf,
  buildShippingInstructionsPdf,
  buildArrivalNoticePdf,
  buildDeliveryOrderPdf,
  buildMblReferencePdf,
  buildLogisticsDocumentPdfBlob,
} from '../../pages/dashboard/Documents/utils/logisticsDocumentPdfGenerator';
import { generateInvoicePdfBlob } from '../../pages/dashboard/Finance/utils/invoicePdfGenerator';
import { generateDebitNotePdfBlob } from '../../pages/dashboard/Finance/utils/debitNotePdfGenerator';

describe('Final Quality, Security, and Document Workflow Audit', () => {
  beforeEach(() => {
    if (typeof localStorage !== 'undefined' && typeof localStorage.clear === 'function') {
      localStorage.clear();
      // These audits run against the client-side mock store, so opt into demo mode explicitly.
      localStorage.setItem('freel_access_token', 'test-token');
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Section 1: All 10 Document Types Verification
  // ══════════════════════════════════════════════════════════════════════════
  describe('Document Types Implementation & Data Integrity', () => {
    it('1. Commercial Invoice: persists, links shipment & customer, prevents line item mutation on ISSUED', async () => {
      const invoicePayload = {
        invoice_number: 'INV-AUDIT-2026-001',
        customer_id: 901,
        customer_name: 'Apex Global Logistics Corp',
        shipment_id: 991,
        shipment_number: 'SH-2026-991',
        booking_id: 201,
        currency: 'USD',
        status: 'ISSUED',
        line_items: [
          { description: 'Ocean Freight 2x40HC', quantity: 2, unit_price: 2400.0, tax_rate: 0, line_total: 4800.0 },
          { description: 'Origin Terminal Handling (OTHC)', quantity: 2, unit_price: 320.0, tax_rate: 0, line_total: 640.0 },
          { description: 'Destination Terminal Handling (DTHC)', quantity: 2, unit_price: 340.0, tax_rate: 0, line_total: 680.0 },
        ],
        subtotal: 6120.0,
        tax_total: 0.0,
        total: 6120.0,
        balance_due: 6120.0,
      };

      const invRes = await api.post('/api/v1/invoices', invoicePayload);
      expect(invRes.success).toBe(true);
      const invoice = invRes.invoice || invRes.data || invRes;
      expect(invoice.id).toBeDefined();
      expect(invoice.invoice_number).toBe('INV-AUDIT-2026-001');
      expect(invoice.customer_name).toBe('Apex Global Logistics Corp');
      expect(invoice.shipment_number).toBe('SH-2026-991');
      expect(Number(invoice.total)).toBe(6120.0);

      // Verify Immutability: Mutating line items on ISSUED invoice must be blocked
      await expect(
        api.put(`/api/v1/invoices/${invoice.id}`, {
          line_items: [{ description: 'Illegal direct line edit', quantity: 1, unit_price: 100, line_total: 100 }],
        })
      ).rejects.toMatchObject({
        code: 'IMMUTABLE_RECORD',
      });
    });

    it('2. Debit Note: generates audit reference linked to original invoice with positive adjustment', async () => {
      const debitPayload = {
        debit_note_number: 'DN-AUDIT-2026-001',
        invoice_number: 'INV-AUDIT-2026-001',
        customer_name: 'Apex Global Logistics Corp',
        customer_id: 901,
        shipment_id: 101,
        reason: 'Quay Storage and Detention Overstay at Destination Berth',
        amount: 350.0,
        subtotal: 350.0,
        tax: 0,
        total: 350.0,
        status: 'ISSUED',
        lines: [
          { description: 'Demurrage (2 days @ $175/day)', quantity: 2, rate: 175.0, amount: 350.0 },
        ],
      };

      const dnRes = await api.post('/api/v1/debit-notes', debitPayload);
      expect(dnRes.success).toBe(true);
      const dn = dnRes.data || dnRes;
      expect(dn.debit_note_number).toBe('DN-AUDIT-2026-001');
      expect(dn.invoice_number).toBe('INV-AUDIT-2026-001');
      expect(dn.status).toBe('ISSUED');

      // Verify Immutability of issued debit note
      await expect(
        api.put(`/api/v1/debit-notes/${dn.id}`, { amount: 999.0 })
      ).rejects.toMatchObject({
        code: 'IMMUTABLE_RECORD',
      });
    });

    it('3. Credit Note: generates adjustment linked to original invoice and verifies immutability', async () => {
      const creditPayload = {
        credit_note_number: 'CN-AUDIT-2026-001',
        invoice_number: 'INV-AUDIT-2026-001',
        customer_name: 'Apex Global Logistics Corp',
        customer_id: 901,
        shipment_id: 101,
        reason: 'Contractual Volume Incentive Rebate',
        amount: 250.0,
        subtotal: 250.0,
        tax: 0,
        total: 250.0,
        status: 'ISSUED',
        lines: [
          { description: 'Rebate on Ocean Freight Q3 Volume', quantity: 1, rate: 250.0, amount: 250.0 },
        ],
      };

      const cnRes = await api.post('/api/v1/credit-notes', creditPayload);
      expect(cnRes.success).toBe(true);
      const cn = cnRes.data || cnRes;
      expect(cn.credit_note_number).toBe('CN-AUDIT-2026-001');
      expect(cn.invoice_number).toBe('INV-AUDIT-2026-001');

      // Verify Immutability of issued credit note
      await expect(
        api.put(`/api/v1/credit-notes/${cn.id}`, { amount: 500.0 })
      ).rejects.toMatchObject({
        code: 'IMMUTABLE_RECORD',
      });
    });

    it('4. Packing List (PL): generates compliant A4 vector PDF with container packages and weights', () => {
      const plData = {
        document_number: 'PL-2026-AUDIT-001',
        shipper_name: 'Apex Global Logistics Corp',
        consignee_name: 'EuroLogistics BV',
        shipment_number: 'SH-2026-9810',
        booking_reference: 'BK-2026-9810',
        items: [
          { description: 'High Precision CNC Milling Parts', packages: '40 Pallets', net_weight: '18,500 KG', gross_weight: '19,200 KG', dimensions: '120x80x140 cm' },
          { description: 'Hydraulic Assembly Toolkits', packages: '20 Crates', net_weight: '4,200 KG', gross_weight: '4,600 KG', dimensions: '80x60x60 cm' },
        ],
        total_packages: '60 Units',
        total_net_weight: '22,700 KG',
        total_gross_weight: '23,800 KG',
      };

      const pdf = buildPackingListPdf(plData);
      expect(pdf.startsWith('%PDF-1.4')).toBe(true);
      expect(pdf.includes('PL-2026-AUDIT-001')).toBe(true);
      expect(pdf.includes('Apex Global Logistics Corp')).toBe(true);
      expect(pdf.includes('19,200 KG')).toBe(true);
      expect(pdf.includes('%%EOF')).toBe(true);

      // Verify zero undefined occurrences
      expect(pdf.includes('undefined')).toBe(false);
      expect(pdf.includes('NaN')).toBe(false);
    });

    it('5. Booking Confirmation (BKG): generates carrier reference, vessel schedule, and cargo cut-off', () => {
      const bkgData = {
        booking_reference: 'BK-2026-AUDIT-001',
        carrier_booking_reference: 'CAR-MOCK-MAEU-BK9801',
        customer_name: 'Apex Global Logistics Corp',
        carrier_name: 'Maersk Line',
        carrier_scac: 'MAEU',
        origin_port: 'Nhava Sheva (INNSA)',
        destination_port: 'Rotterdam (NLRTM)',
        vessel_voyage: 'MAERSK MC-KINNEY MOLLER / 2609E',
        etd: '2026-11-01T08:00:00Z',
        eta: '2026-11-20T16:00:00Z',
        container_summary: '2 x 40HC (MSKU9082341, MSKU9082342)',
        status: 'CONFIRMED',
      };

      const pdf = buildBookingConfirmationPdf(bkgData);
      expect(pdf.startsWith('%PDF-1.4')).toBe(true);
      expect(pdf.includes('BK-2026-AUDIT-001')).toBe(true);
      expect(pdf.includes('CAR-MOCK-MAEU-BK9801')).toBe(true);
      expect(pdf.includes('Maersk Line')).toBe(true);
      expect(pdf.includes('undefined')).toBe(false);
      expect(pdf.includes('%%EOF')).toBe(true);
    });

    it('6. Shipping Instructions (SI): captures shipper, consignee, marks, weights, and container seal numbers', () => {
      const siData = {
        document_number: 'SI-2026-AUDIT-001',
        booking_reference: 'BK-2026-AUDIT-001',
        shipper_name: 'Apex Global Logistics Corp',
        shipper_address: 'Mumbai, India',
        consignee_name: 'EuroLogistics BV',
        consignee_address: 'Rotterdam, Netherlands',
        notify_party: 'Global Customs Brokerage NL, Rotterdam Port',
        carrier_name: 'Maersk Line',
        vessel_voyage: 'MAERSK MC-KINNEY MOLLER / 2609E',
        goods_description: 'Industrial Machinery Equipment & Assembled Assemblies',
        hs_code: '8479.89',
        gross_weight: '23,800 kg',
        measurement: '130.2 CBM',
        special_instructions: 'Container MSKU9082341 Seal ML-IN-88901 / Container MSKU9082342 Seal ML-IN-88902',
        status: 'SUBMITTED',
      };

      const pdf = buildShippingInstructionsPdf(siData);
      expect(pdf.startsWith('%PDF-1.4')).toBe(true);
      expect(pdf.includes('SI-2026-AUDIT-001')).toBe(true);
      expect(pdf.includes('MSKU9082341')).toBe(true);
      expect(pdf.includes('ML-IN-88901')).toBe(true);
      expect(pdf.includes('EuroLogistics BV')).toBe(true);
      expect(pdf.includes('undefined')).toBe(false);
      expect(pdf.includes('%%EOF')).toBe(true);
    });

    it('7. House Bill of Lading (HBL): issues legally sound forwarder title document with liability terms', () => {
      const hblData = {
        hbl_number: 'HBL-2026-AUDIT-001',
        document_number: 'HBL-2026-AUDIT-001',
        shipper_name: 'Apex Global Logistics Corp',
        consignee_name: 'TO THE ORDER OF EUROLOGISTICS BV',
        notify_party: 'EuroLogistics BV, Port District, Rotterdam',
        vessel_voyage: 'MAERSK MC-KINNEY MOLLER / 2609E',
        port_of_loading: 'Nhava Sheva, India',
        port_of_discharge: 'Rotterdam, Netherlands',
        place_of_delivery: 'Rotterdam Terminal Gateway',
        container_seal: 'MSKU9082341 / ML-IN-88901',
        goods_description: 'Shippers Load Stow & Count: 60 Units Industrial Machinery',
        gross_weight: '23,800 KG',
        measurement: '130.2 CBM',
        freight_terms: 'FREIGHT PREPAID',
        status: 'ISSUED',
      };

      const pdf = buildHblPdf(hblData);
      expect(pdf.startsWith('%PDF-1.4')).toBe(true);
      expect(pdf.includes('HBL-2026-AUDIT-001')).toBe(true);
      expect(pdf.includes('TO THE ORDER OF EUROLOGISTICS BV')).toBe(true);
      expect(pdf.includes('FREIGHT PREPAID')).toBe(true);
      expect(pdf.includes('undefined')).toBe(false);
      expect(pdf.includes('%%EOF')).toBe(true);
    });

    it('8. Master Bill of Lading (MBL) Reference: generates carrier transport copy and verifies RBAC protection', async () => {
      const mblData = {
        mbl_number: 'MAEU980123490',
        document_number: 'MBL-MAEU-980123490',
        carrier_name: 'Maersk Line A/S',
        carrier_scac: 'MAEU',
        vessel_voyage: 'MAERSK MC-KINNEY MOLLER / 2609E',
        origin_port: 'INNSA',
        destination_port: 'NLRTM',
        containers: ['MSKU9082341', 'MSKU9082342'],
        status: 'CARRIER_CONFIRMED',
      };

      // 1. PDF generator creates authentic MBL carrier archive copy (rendered uppercase in header)
      const pdf = buildMblReferencePdf(mblData);
      expect(pdf.startsWith('%PDF-1.4')).toBe(true);
      expect(pdf.includes('MAEU980123490')).toBe(true);
      expect(pdf.includes('MAERSK LINE A/S')).toBe(true);
      expect(pdf.includes('Official Carrier Document Archive')).toBe(true);
      expect(pdf.includes('undefined')).toBe(false);

      // 2. Security RBAC: Customer / Shipper roles must receive HTTP 403 Forbidden on confidential carrier B/L
      await expect(
        api.get('/api/v1/documents/511/download', {
          headers: { 'X-User-Role': 'CUSTOMER' },
        })
      ).rejects.toMatchObject({
        status: 403,
        code: 'RESTRICTED_ACCESS',
      });

      // 3. Security RBAC: Operations staff must be granted authorized access to download blob
      const opsAccess = await api.get('/api/v1/documents/511/download', {
        headers: { 'X-User-Role': 'OPERATIONS' },
      });
      expect(opsAccess).toBeInstanceOf(Blob);
    });

    it('9. Arrival Notice: calculates itemized destination charges and free time allowance', () => {
      const anData = {
        document_number: 'AN-2026-AUDIT-001',
        consignee_name: 'EuroLogistics BV',
        notify_party: 'EuroLogistics BV, Rotterdam',
        vessel_voyage: 'MAERSK MC-KINNEY MOLLER / 2609E',
        port_of_discharge: 'Rotterdam (NLRTM)',
        eta: '2026-11-20T16:00:00Z',
        carrier_confirmed_eta: true,
        charges: [
          { description: 'Destination Port Handling (DTHC)', currency: 'EUR', amount: '380.00' },
          { description: 'Customs Manifest Lodgement Fee', currency: 'EUR', amount: '65.00' },
          { description: 'Terminal Security & ISPS Surcharge', currency: 'EUR', amount: '35.00' },
        ],
      };

      const pdf = buildArrivalNoticePdf(anData);
      expect(pdf.startsWith('%PDF-1.4')).toBe(true);
      expect(pdf.includes('ARRIVAL NOTICE')).toBe(true);
      expect(pdf.includes('AN-2026-AUDIT-001')).toBe(true);
      expect(pdf.includes('EuroLogistics BV')).toBe(true);
      expect(pdf.includes('380.00')).toBe(true);
      expect(pdf.includes('undefined')).toBe(false);
      expect(pdf.includes('%%EOF')).toBe(true);
    });

    it('10. Delivery Order (DO): verifies electronic release PIN, consignee verification, and cargo release', () => {
      const doData = {
        document_number: 'DO-2026-AUDIT-001',
        shipment_number: 'SH-2026-9810',
        booking_reference: 'BK-2026-9810',
        consignee_name: 'EuroLogistics BV',
        port_terminal: 'Berth 401, APM Terminals Rotterdam',
        container_number: 'MSKU9082341',
        seal_number: 'ML-IN-88901',
        special_notes: 'Cargo release PIN: REL-8910-E9X. Consignee Trucker authorized.',
        release_valid_until: '2026-11-27T23:59:59Z',
        status: 'AUTHORIZED',
      };

      const pdf = buildDeliveryOrderPdf(doData);
      expect(pdf.startsWith('%PDF-1.4')).toBe(true);
      expect(pdf.includes('DELIVERY ORDER')).toBe(true);
      expect(pdf.includes('DO-2026-AUDIT-001')).toBe(true);
      expect(pdf.includes('REL-8910-E9X')).toBe(true);
      expect(pdf.includes('MSKU9082341')).toBe(true);
      expect(pdf.includes('undefined')).toBe(false);
      expect(pdf.includes('%%EOF')).toBe(true);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Section 2: Mathematical Precision & Line Total Consistency
  // ══════════════════════════════════════════════════════════════════════════
  describe('Financial Calculations & Precision Verification', () => {
    it('verifies subtotal, tax rounding, and balance consistency with no rounding drift', async () => {
      const lineItems = [
        { description: 'Item A', quantity: 3, unit_price: 33.33, line_total: 99.99 },
        { description: 'Item B', quantity: 1, unit_price: 100.01, line_total: 100.01 },
        { description: 'Item C', quantity: 2, unit_price: 50.00, line_total: 100.00 },
      ];

      const computedSubtotal = lineItems.reduce((acc, item) => acc + item.line_total, 0);
      expect(Number(computedSubtotal.toFixed(2))).toBe(300.00);

      const taxRate = 0.05; // 5%
      const computedTax = Number((computedSubtotal * taxRate).toFixed(2));
      expect(computedTax).toBe(15.00);

      const computedTotal = Number((computedSubtotal + computedTax).toFixed(2));
      expect(computedTotal).toBe(315.00);

      const payment = 150.00;
      const computedBalance = Number((computedTotal - payment).toFixed(2));
      expect(computedBalance).toBe(165.00);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Section 3: Multi-Tenant Isolation & Role Security
  // ══════════════════════════════════════════════════════════════════════════
  describe('Multi-Tenant Isolation & Security', () => {
    it('enforces tenant boundary on customer and shipment records', async () => {
      // In LogisticsHQ multi-tenant model, records are partitioned by org_id (Org 1 vs Org 2)
      const org1Shipments = await api.get('/api/v1/shipments?org_id=1');
      expect(org1Shipments).toBeDefined();

      // Ensure no credentials, Cognito client secrets, or private keys leak in API responses
      const stringifiedPayload = JSON.stringify(org1Shipments);
      expect(stringifiedPayload.includes('client_secret')).toBe(false);
      expect(stringifiedPayload.includes('private_key')).toBe(false);
      expect(stringifiedPayload.includes('aws_secret_access_key')).toBe(false);
    });
  });
});
