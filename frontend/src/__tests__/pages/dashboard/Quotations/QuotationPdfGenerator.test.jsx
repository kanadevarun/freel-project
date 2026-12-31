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

  it('builds a valid PDF from the quotation itself, with no invented charges', () => {
    const pdfStr = buildQuotationPdf(mockQuote);
    expect(pdfStr).toContain('%PDF-1.4');
    expect(pdfStr).toContain('QUOTATION');
    expect(pdfStr).toContain('QT-2026-DEV-001');
    expect(pdfStr).toContain('CHARGES INCLUDED IN THE PRICE');
    expect(pdfStr).toContain('Ocean Base Freight \\(40HC\\)');
    expect(pdfStr).toContain('USD 2,850.00');
    expect(pdfStr).not.toContain('Origin terminal handling');
    expect(pdfStr).toContain('%%EOF');
  });

  it('shows comments, charges to be confirmed, charges not included and the quotation terms', () => {
    const pdf = buildQuotationPdf({
      quotation_number: 'QT-9', transport_mode: 'AIR', currency: 'USD', total_amount: 846,
      commercial_terms: 'Valid for 7 days.\n!Cargo must be palletised.',
      customer_notes: 'Send the packing list before cut-off.',
      charge_items: [
        { charge_name: 'Air freight', notes: 'EK 501 direct', calculation_basis: 'PER_CHARGEABLE_KG', quantity: 400, unit_price: 2.04, total_sell: 816 },
        { charge_name: 'AWB fee', quantity: 1, unit_price: 30, total_sell: 30 },
        { charge_name: 'Airline fee', notes: 'Usually USD 70 to 250', quantity: 1, unit_price: 0, total_sell: 0 },
        { charge_name: 'Storage', notes: 'After 48 hours', calculation_basis: 'PER_KG', unit_price: 0.15, is_optional: true },
      ],
    });
    expect(pdf).toContain('EK 501 direct');
    expect(pdf).toContain('USD 846.00');
    expect(pdf).toContain('2.04 / kg');
    expect(pdf).toContain('MANDATORY: PRICE TO BE CONFIRMED');
    expect(pdf).toContain('Usually USD 70 to 250');
    expect(pdf).toContain('NOT INCLUDED: BILLED ONLY IF THEY APPLY');
    expect(pdf).toContain('USD 0.15 per kg');
    expect(pdf).toContain('Valid for 7 days.');
    expect(pdf).toContain('.8 .109804 .109804 rg 1 0 0 1'); // the "!" line is printed red
    expect(pdf).toContain('Cargo must be palletised.');
    expect(pdf).toContain('Send the packing list before cut-off.');
    expect(pdf).not.toContain('!Cargo');
    expect(pdf).toContain('Page 1 of 1');
  });

  it('an air quotation without its own terms gets the standard air terms; a long one continues on page 2', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ charge_name: `Charge ${i + 1}`, quantity: 1, unit_price: 10, total_sell: 10 }));
    const pdf = buildQuotationPdf({ quotation_number: 'QT-10', transport_mode: 'AIR', charge_items: many });
    expect(pdf).toContain('chargeable weight');
    expect(pdf).toContain('Charge 40');
    expect(pdf).toContain('CHARGES INCLUDED IN THE PRICE \\(continued\\)');
    expect(pdf).toContain('Page 2 of 2');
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
