import { describe, it, expect } from 'vitest';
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
} from '../../../../pages/dashboard/Documents/utils/logisticsDocumentPdfGenerator';

describe('LogisticsDocumentPdfGenerators Suite', () => {
  it('generates standard-compliant PDF 1.4 for Packing List (PL)', () => {
    const plData = {
      document_number: 'PL-2026-TEST-001',
      shipper_name: 'Alpha Exports Ltd.',
      consignee_name: 'Beta Imports Corp',
      shipment_number: 'SH-2026-TEST-99',
      booking_reference: 'BKG-2026-TEST-99',
      items: [
        { description: 'Precision Medical Sensors', packages: '50 boxes', net_weight: '500 kg', gross_weight: '550 kg', dimensions: '50x40x30 cm' },
      ],
      total_packages: '50 boxes',
      total_net_weight: '500 kg',
      total_gross_weight: '550 kg',
    };

    const pdf = buildPackingListPdf(plData);
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.includes('PACKING LIST')).toBe(true);
    expect(pdf.includes('PL-2026-TEST-001')).toBe(true);
    expect(pdf.includes('Alpha Exports Ltd.')).toBe(true);
    expect(pdf.includes('%%EOF')).toBe(true);

    const blob = buildLogisticsDocumentPdfBlob({ ...plData, doc_type: 'PACKING_LIST' });
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('application/pdf');
  });

  it('generates standard-compliant PDF 1.4 for Booking Confirmation (BKG)', () => {
    const bkgData = {
      booking_reference: 'BKG-2026-CONF-001',
      customer_name: 'Zenith Logistics',
      carrier_name: 'Hapag-Lloyd',
      origin_port: 'Mumbai (INNSA)',
      destination_port: 'Rotterdam (NLRTM)',
      vessel_voyage: 'EXPRESS VOYAGER / V.009',
      carrier_booking_reference: 'HL-TEST-9988',
      status: 'CONFIRMED',
    };

    const pdf = buildBookingConfirmationPdf(bkgData);
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.includes('BOOKING CONFIRMATION')).toBe(true);
    expect(pdf.includes('BKG-2026-CONF-001')).toBe(true);
    expect(pdf.includes('Hapag-Lloyd')).toBe(true);
    expect(pdf.includes('%%EOF')).toBe(true);

    const blob = buildLogisticsDocumentPdfBlob({ ...bkgData, doc_type: 'BOOKING_CONFIRMATION' });
    expect(blob).toBeInstanceOf(Blob);
  });

  it('generates standard-compliant PDF 1.4 for Commercial Credit Note (CN)', () => {
    const cnData = {
      credit_note_number: 'CN-2026-TEST-001',
      customer_name: 'Apex Global Logistics Corp',
      reference_invoice: 'INV-2026-001',
      shipment_reference: 'SH-2026-001',
      currency: 'USD',
      status: 'ISSUED',
      amount: 100.0,
      lines: [
        { description: 'Contract rate discount rebate', quantity: 1, unit_rate: 100.0, tax: 0, amount: 100.0 },
      ],
    };

    const pdf = buildCreditNotePdf(cnData);
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.includes('COMMERCIAL CREDIT NOTE')).toBe(true);
    expect(pdf.includes('CN-2026-TEST-001')).toBe(true);
    expect(pdf.includes('INV-2026-001')).toBe(true);
    expect(pdf.includes('USD 100.00')).toBe(true);
    expect(pdf.includes('%%EOF')).toBe(true);

    const blob = buildLogisticsDocumentPdfBlob({ ...cnData, doc_type: 'CREDIT_NOTE' });
    expect(blob).toBeInstanceOf(Blob);
  });

  it('generates standard-compliant PDF 1.4 for House Bill of Lading (HBL)', () => {
    const hblData = {
      hbl_number: 'HBL-2026-EX-001',
      shipper_name: 'Sunrise Exporters',
      consignee_name: 'Continental Buyers GmbH',
      port_of_loading: 'Nhava Sheva',
      port_of_discharge: 'Hamburg',
      related_mbl: 'MEDU8822001',
      freight_terms: 'Prepaid',
    };

    const pdf = buildHblPdf(hblData);
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.includes('HOUSE BILL OF LADING')).toBe(true);
    expect(pdf.includes('HBL-2026-EX-001')).toBe(true);
    expect(pdf.includes('Nhava Sheva')).toBe(true);
    expect(pdf.includes('%%EOF')).toBe(true);

    const blob = buildLogisticsDocumentPdfBlob({ ...hblData, doc_type: 'HBL' });
    expect(blob).toBeInstanceOf(Blob);
  });

  it('generates standard-compliant PDF 1.4 for Shipping Instructions (SI)', () => {
    const siData = {
      si_number: 'SI-2026-TEST-001',
      booking_reference: 'BKG-2026-001',
      carrier_name: 'Maersk Line',
      goods_description: 'Industrial Machine Parts',
      hs_code: '8479.89',
      gross_weight: '1,200 kg',
      status: 'Submitted',
    };

    const pdf = buildShippingInstructionsPdf(siData);
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.includes('SHIPPING INSTRUCTIONS')).toBe(true);
    expect(pdf.includes('SI-2026-TEST-001')).toBe(true);
    expect(pdf.includes('8479.89')).toBe(true);
    expect(pdf.includes('%%EOF')).toBe(true);

    const blob = buildLogisticsDocumentPdfBlob({ ...siData, doc_type: 'SHIPPING_INSTRUCTIONS' });
    expect(blob).toBeInstanceOf(Blob);
  });

  it('generates standard-compliant PDF 1.4 for Arrival Notice (AN) and Delivery Order (DO)', () => {
    const anData = {
      an_number: 'AN-2026-TEST-001',
      consignee_name: 'Global Imports GmbH',
      port_of_discharge: 'Hamburg, Germany',
      eta: '25 Nov 2026',
      charges: [{ description: 'Terminal handling charge', currency: 'USD', amount: '180.00', payable_to: 'Eurogate Terminal' }],
    };

    const anPdf = buildArrivalNoticePdf(anData);
    expect(anPdf.startsWith('%PDF-1.4')).toBe(true);
    expect(anPdf.includes('ARRIVAL NOTICE')).toBe(true);
    expect(anPdf.includes('AN-2026-TEST-001')).toBe(true);

    const doData = {
      do_number: 'DO-2026-TEST-001',
      consignee_name: 'Global Imports GmbH',
      container_number: 'MSKU9821045',
      release_valid_until: '30 Nov 2026',
    };

    const doPdf = buildDeliveryOrderPdf(doData);
    expect(doPdf.startsWith('%PDF-1.4')).toBe(true);
    expect(doPdf.includes('DELIVERY ORDER')).toBe(true);
    expect(doPdf.includes('DO-2026-TEST-001')).toBe(true);
    expect(doPdf.includes('MSKU9821045')).toBe(true);
  });

  it('generates standard-compliant PDF 1.4 for Master Bill of Lading (MBL) reference copy', () => {
    const mblData = {
      mbl_number: 'MBL-MSKU-98210452',
      carrier_name: 'Maersk Line',
      shipment_number: 'SH-2026-001',
      status: 'VERIFIED',
    };

    const pdf = buildMblReferencePdf(mblData);
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.includes('MASTER BILL OF LADING')).toBe(true);
    expect(pdf.includes('CARRIER-ISSUED OFFICIAL RECORD')).toBe(true);
    expect(pdf.includes('MBL-MSKU-98210452')).toBe(true);
  });
});
