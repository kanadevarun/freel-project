import { describe, it, expect } from 'vitest';
import { applyRfqQuery, buildRfqQuery, normalizeStage, rfqsToCsv, stageLabel } from '../../../pages/dashboard/RFQ/utils/rfqListModel';
import { calculateRFQCompleteness } from '../../../pages/dashboard/RFQ/utils/completeness';

describe('rfqListModel', () => {
  it('maps old short stage names to the STAGE_* codes', () => {
    expect(normalizeStage('WON')).toBe('STAGE_WON');
    expect(normalizeStage('quote_sent')).toBe('STAGE_QUOTE_SENT');
    expect(normalizeStage('DRAFT')).toBe('STAGE_RFQ_CREATED');
    expect(normalizeStage('')).toBe('STAGE_RFQ_CREATED');
    expect(normalizeStage('STAGE_LOST')).toBe('STAGE_LOST');
  });

  it('labels stages in plain words', () => {
    expect(stageLabel('STAGE_QUOTE_SENT')).toBe('Quote sent');
    expect(stageLabel('WON')).toBe('Won');
  });

  it('builds the server query from the page state', () => {
    expect(buildRfqQuery({ page: 1, pageSize: 8, tab: 'ALL', search: ' ', incoterm: 'ALL' })).toEqual({ limit: 8, offset: 0 });
    expect(buildRfqQuery({ page: 3, pageSize: 8, tab: 'won', search: ' tata ', incoterm: 'FOB' }))
      .toEqual({ limit: 8, offset: 16, stage: 'won', search: 'tata', incoterm: 'FOB' });
  });

  it('exports CSV with formulas neutralised and plain stage names', () => {
    const csv = rfqsToCsv([{ rfq_number: 'RFQ-1', customer_name: '+cmd', stage: 'QUOTE_SENT', created_at: '2026-10-31T10:00:00Z' }]);
    const [, row] = csv.split('\r\n');
    expect(row).toContain(`"'+cmd"`);
    expect(row).toContain('"Quote sent"');
    expect(row).toContain('"2026-10-31"');
  });

  it('uses the list cargo totals when items are not loaded', () => {
    const fromList = calculateRFQCompleteness({
      origin: 'INNSA', destination: 'DEHAM', incoterms: 'FOB', target_date: '2026-12-01', stage: 'STAGE_RFQ_CREATED',
      items_count: 2, total_weight_kg: 1200, total_volume_cbm: 8, has_cargo_description: true,
    });
    expect(fromList.completedCount).toBe(7);
    expect(fromList.statusLabel).toBe('Ready for Quotation');

    const won = calculateRFQCompleteness({ stage: 'WON' });
    expect(won.statusLabel).toBe('Won');
  });

  describe('applyRfqQuery (demo data / unfiltered servers)', () => {
    const all = [
      { rfq_number: 'R-1', stage: 'WON', customer_name: 'Apex Global', incoterms: 'FOB', origin: 'INNSA' },
      { rfq_number: 'R-2', stage: 'STAGE_QUOTE_GENERATED', customer_name: 'Nordic Freight', incoterms: 'CIF' },
      { rfq_number: 'R-3', stage: 'STAGE_PRICING_ASSIGNED', customer_name: 'Bharat Tech', incoterms: 'DAP' },
      { rfq_number: 'R-4', stage: 'STAGE_RFQ_CREATED', customer_name: 'Euro-Asia', incoterms: 'FOB' },
      { rfq_number: 'R-5', stage: 'STAGE_LOST', customer_name: 'Solaria', incoterms: 'FOB' },
    ];

    it('shows only the clicked tab, with counts for every tab', () => {
      const won = applyRfqQuery(all, { stage: 'won', limit: 8, offset: 0 });
      expect(won.data.map((r) => r.rfq_number)).toEqual(['R-1']);
      expect(won.total_count).toBe(1);
      expect(won.stage_counts).toEqual({ all: 5, new: 1, quoting: 2, won: 1, lost: 1 });
      expect(applyRfqQuery(all, { stage: 'quoting' }).data.map((r) => r.rfq_number)).toEqual(['R-2', 'R-3']);
      expect(applyRfqQuery(all, { stage: 'new' }).data.map((r) => r.rfq_number)).toEqual(['R-4']);
    });

    it('applies search, Incoterm and paging', () => {
      expect(applyRfqQuery(all, { search: 'nordic' }).total_count).toBe(1);
      expect(applyRfqQuery(all, { search: 'innsa' }).data[0].rfq_number).toBe('R-1');
      expect(applyRfqQuery(all, { incoterm: 'FOB' }).total_count).toBe(3);
      const page2 = applyRfqQuery(all, { limit: 2, offset: 2 });
      expect(page2.data.map((r) => r.rfq_number)).toEqual(['R-3', 'R-4']);
      expect(page2.total_count).toBe(5);
    });
  });
});
