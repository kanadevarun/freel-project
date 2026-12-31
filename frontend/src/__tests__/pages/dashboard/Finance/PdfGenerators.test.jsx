import { describe, it, expect } from 'vitest';
import { buildInvoicePdf, buildInvoicePdfBlob } from '../../../../pages/dashboard/Finance/utils/invoicePdfGenerator';
import { buildDebitNotePdf, buildDebitNotePdfBlob } from '../../../../pages/dashboard/Finance/utils/debitNotePdfGenerator';

describe('Authoritative Invoice and Debit Note PDF Generators', () => {
  const sampleInvoice = {
    id: 301,
    invoice_number: 'INV-2026-001',
    customer_name: 'ABC Exports Pvt. Ltd.',
    customer_address: 'Pune, Maharashtra, India',
    customer_tax_id: 'US-EIN-987654321',
    shipment_number: 'SH-2026-001',
    booking_number: 'BKG-2026-001',
    route: 'Mumbai (INNSA) -> Hamburg (DEHAM)',
    service_mode: 'Ocean Freight • FCL',
    amount: 1475.0,
    total_amount: 1475.0,
    subtotal: 1475.0,
    tax_amount: 0.0,
    paid_amount: 1475.0,
    balance_due: 0.0,
    currency: 'USD',
    status: 'Paid',
    invoice_date: '2026-10-12',
    due_date: '2026-11-11',
    line_items: [
      { description: 'Ocean freight', quantity: 1, rate: 1250.0, amount: 1250.0 },
      { description: 'Origin handling', quantity: 1, rate: 180.0, amount: 180.0 },
      { description: 'Documentation fee', quantity: 1, rate: 45.0, amount: 45.0 },
    ],
  };

  const sampleDebitNote = {
    id: 401,
    debit_note_number: 'DN-2026-001',
    invoice_number: 'INV-2026-001',
    shipment_number: 'SH-2026-001',
    customer_name: 'ABC Exports Pvt. Ltd.',
    customer_address: 'Pune, Maharashtra, India',
    customer_tax_id: 'US-EIN-987654321',
    amount: 200.0,
    total_amount: 200.0,
    subtotal: 200.0,
    tax_amount: 0.0,
    currency: 'USD',
    status: 'ISSUED',
    reason: 'Additional handling charge confirmed after original invoice',
    line_items: [
      { description: 'Additional handling charge', quantity: 1, unit_price: 125.0, total_amount: 125.0 },
      { description: 'Demurrage / detention adjustment (if applicable)', quantity: 1, unit_price: 75.0, total_amount: 75.0 },
    ],
  };

  it('builds compliant PDF 1.4 for commercial invoice matching reference design', () => {
    const pdfStr = buildInvoicePdf(sampleInvoice);

    expect(pdfStr.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfStr).toContain('COMMERCIAL INVOICE');
    expect(pdfStr).toContain('INV-2026-001');
    expect(pdfStr).toContain('ABC Exports Pvt. Ltd.');
    expect(pdfStr).toContain('SH-2026-001');
    expect(pdfStr).toContain('BKG-2026-001');
    expect(pdfStr).toContain('Ocean freight');
    expect(pdfStr).toContain('Origin handling');
    expect(pdfStr).toContain('Documentation fee');
    expect(pdfStr).toContain('1,475.00');
    expect(pdfStr).toContain('PAYMENT INSTRUCTIONS');
    expect(pdfStr).not.toContain('undefined');
    expect(pdfStr).not.toContain('NaN');
    expect(pdfStr).toContain('%%EOF');
  });

  it('builds compliant PDF 1.4 for commercial debit note matching reference design', () => {
    const pdfStr = buildDebitNotePdf(sampleDebitNote);

    expect(pdfStr.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfStr).toContain('COMMERCIAL DEBIT NOTE');
    expect(pdfStr).toContain('DN-2026-001');
    expect(pdfStr).toContain('ABC Exports Pvt. Ltd.');
    expect(pdfStr).toContain('INV-2026-001');
    expect(pdfStr).toContain('SH-2026-001');
    expect(pdfStr).toContain('Additional handling charge');
    expect(pdfStr).toContain('Demurrage / detention adjustment');
    expect(pdfStr).toContain('TOTAL DEBIT AMOUNT');
    expect(pdfStr).toContain('200.00');
    expect(pdfStr).toContain('ADJUSTMENT EXPLANATION');
    expect(pdfStr).toContain('PAYMENT / SETTLEMENT INSTRUCTIONS');
    expect(pdfStr).not.toContain('undefined');
    expect(pdfStr).not.toContain('NaN');
    expect(pdfStr).toContain('%%EOF');
  });

  it('creates valid application/pdf Blob objects for export', () => {
    const invBlob = buildInvoicePdfBlob(sampleInvoice);
    expect(invBlob.type).toBe('application/pdf');
    expect(invBlob.size).toBeGreaterThan(500);

    const dnBlob = buildDebitNotePdfBlob(sampleDebitNote);
    expect(dnBlob.type).toBe('application/pdf');
    expect(dnBlob.size).toBeGreaterThan(500);
  });

  it('handles draft invoice with sample placeholders gracefully', () => {
    const draftInvoice = {
      id: 304,
      invoice_number: 'INV-2026-004',
      status: 'Draft',
      total_amount: 4250.0,
      currency: 'USD',
    };
    const pdfStr = buildInvoicePdf(draftInvoice);
    expect(pdfStr).toContain('SAMPLE \x7f DRAFT');
    expect(pdfStr).toContain('4,250.00');
    expect(pdfStr).not.toContain('undefined');
    expect(pdfStr).not.toContain('NaN');
  });

  it('handles partially paid invoice with accurate paid amount and remaining balance', () => {
    const partialInvoice = {
      id: 302,
      invoice_number: 'INV-2026-002',
      status: 'Partially Paid',
      total_amount: 3150.0,
      paid_amount: 1000.0,
      balance_due: 2150.0,
      currency: 'USD',
    };
    const pdfStr = buildInvoicePdf(partialInvoice);
    expect(pdfStr).toContain('3,150.00');
    expect(pdfStr).toContain('BALANCE DUE');
    expect(pdfStr).toContain('2,150.00');
    expect(pdfStr).not.toContain('undefined');
    expect(pdfStr).not.toContain('NaN');
  });

  it('handles overdue invoice with full balance due', () => {
    const overdueInvoice = {
      id: 303,
      invoice_number: 'INV-2026-003',
      status: 'Overdue',
      total_amount: 8450.0,
      paid_amount: 0.0,
      balance_due: 8450.0,
      currency: 'USD',
    };
    const pdfStr = buildInvoicePdf(overdueInvoice);
    expect(pdfStr).toContain('OVERDUE');
    expect(pdfStr).toContain('8,450.00');
    expect(pdfStr).not.toContain('undefined');
  });

  it('continues long invoices onto more pages with a valid file layout', () => {
    const lines = Array.from({ length: 40 }, (_, i) => ({ description: `Charge ${i + 1}`, quantity: 1, rate: 10, amount: 10 }));
    const pdfStr = buildInvoicePdf({ invoice_number: 'INV-LONG-1', status: 'Issued', customer_name: 'Long Co', line_items: lines });
    expect(pdfStr).toContain('/Count 2');
    expect(pdfStr).toContain('Page 2 of 2');
    expect(pdfStr).toContain('INV-LONG-1 \\(continued\\)');
    expect(pdfStr).toContain('400.00');
    expect(pdfStr).not.toContain('NOT SET');
    // the xref table must point at the real byte where it starts
    const startxref = Number(pdfStr.match(/startxref\n(\d+)/)[1]);
    expect(pdfStr.slice(startxref, startxref + 4)).toBe('xref');
  });
});
