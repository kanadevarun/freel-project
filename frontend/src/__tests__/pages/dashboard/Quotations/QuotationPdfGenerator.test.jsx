import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildQuotationPdf,
  buildQuotationPdfBlob,
  generateQuotationPDF
} from '../../../../pages/dashboard/Quotations/utils/quotationPdfGenerator';

describe('Quotation PDF Generator & Handlers', () => {
  const mockQuote = {
    id: 101,
    quotation_number: 'QT-2026-DEV-001',
    customer_name: 'Apex Global Logistics Corp',
    origin: 'Nhava Sheva, IN (INNSA)',
    destination: 'Rotterdam, NL (NLRTM)',
    transport_mode: 'OCEAN_FCL',
    carrier_name: 'Maersk Line (MAEU)',
    transit_time_days: 24,
    currency: 'USD',
    subtotal: 2550,
    surcharges: 300,
    total_amount: 2850,
    charges: [
      { charge_name: 'Ocean Base Freight (40HC)', charge_type: 'FREIGHT', currency: 'USD', amount: 1850 },
      { charge_name: 'Bunker Adjustment Factor (BAF)', charge_type: 'SURCHARGE', currency: 'USD', amount: 300 },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('builds a valid PDF 1.4 specification string', () => {
    const pdfStr = buildQuotationPdf(mockQuote);
    expect(pdfStr).toContain('%PDF-1.4');
    expect(pdfStr).toContain('FREIGHT');
    expect(pdfStr).toContain('QUOTATION');
    expect(pdfStr).toContain('SHIPMENT OVERVIEW');
    expect(pdfStr).toContain('QUOTED CHARGES');
    expect(pdfStr).toContain('TOTAL QUOTED AMOUNT');
    expect(pdfStr).toContain('INCLUSIONS, EXCLUSIONS & COMMERCIAL NOTES');
    expect(pdfStr).toContain('QT-2026-DEV-001');
    expect(pdfStr).toContain('%%EOF');
  });

  it('compiles a Blob with application/pdf type', () => {
    const blob = buildQuotationPdfBlob(mockQuote);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(500);
  });

  it('opens new tab for view mode', () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({});
    const createObjectURLSpy = vi.spyOn(window.URL, 'createObjectURL').mockReturnValue('blob:http://localhost/mock-pdf');

    generateQuotationPDF(mockQuote, 'view');

    expect(createObjectURLSpy).toHaveBeenCalled();
    expect(openSpy).toHaveBeenCalledWith('blob:http://localhost/mock-pdf', '_blank');
  });

  it('triggers download for download mode', () => {
    const appendChildSpy = vi.spyOn(document.body, 'appendChild');
    const createObjectURLSpy = vi.spyOn(window.URL, 'createObjectURL').mockReturnValue('blob:http://localhost/mock-pdf');

    generateQuotationPDF(mockQuote, 'download');

    expect(createObjectURLSpy).toHaveBeenCalled();
    expect(appendChildSpy).toHaveBeenCalled();
  });
});
