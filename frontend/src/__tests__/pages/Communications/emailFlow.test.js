import { describe, it, expect } from 'vitest';
import { tagOffers, quoteReplyText, quoteDetails, askMissingText, companyFromEmail } from '../../../pages/dashboard/Communications/emailFlow';

const offer = (airline, total, h) => ({ airline, total, currency: 'USD', departs: '2027-01-02T00:00:00Z', arrives: new Date(Date.parse('2027-01-02T00:00:00Z') + h * 3600000).toISOString() });

describe('email step panel helpers', () => {
  it('tags the cheapest and the fastest offer once each', () => {
    const tagged = tagOffers([offer('Qatar', 1140, 20), offer('Emirates', 1080, 30), offer('Air India', 1120, 4)]);
    expect(tagged.map((o) => o.tag)).toEqual(['', 'Cheapest', 'Fastest']);
  });

  it('gives no fastest tag when offers have no flight times', () => {
    expect(tagOffers([{ airline: 'A', total: 2 }, { airline: 'B', total: 1 }]).map((o) => o.tag)).toEqual(['', 'Cheapest']);
  });

  it('writes the quote with the 20% sell price, not the airline price', () => {
    const text = quoteReplyText({ name: 'Priya', route: 'BOM → DXB', weightKg: 400, offers: [{ airline: 'Emirates', total: 1000, currency: 'USD', via: '' }] });
    expect(text).toContain('Dear Priya,');
    expect(text).toContain('BOM → DXB, 400 kg chargeable');
    expect(text).toContain('Emirates: $1,200.00');
    expect(text).not.toContain('$1,000');
  });

  it('turns an email domain into a company name', () => {
    expect(companyFromEmail('ops@apex-trade.com')).toBe('Apex Trade');
    expect(companyFromEmail('')).toBe('');
  });
});

describe('quoteDetails / askMissingText', () => {
  it('fills gaps from the customer text and lists what is still missing', () => {
    const { details, missing } = quoteDetails(
      { origin: 'BOM', destination: 'DXB', weight_kg: 310, pieces: 2, commodity: 'Auto parts', ready_date: 'Monday' },
      { volume_cbm: 2.4, dimensions: '120 x 100 x 100 cm' },
    );
    expect(details.volume_cbm).toBe(2.4);
    expect(missing.map((m) => m.key)).toEqual(['incoterms', 'dangerous_goods']);
  });

  it('counts a "not dangerous goods" answer as given', () => {
    const { missing } = quoteDetails({ origin: 'BOM', destination: 'DXB', weight_kg: 1, volume_cbm: 1, pieces: 1, commodity: 'x', ready_date: 'Mon', incoterms: 'FCA' }, { dangerous_goods: false });
    expect(missing).toEqual([]);
  });

  it('writes a reply that asks for each missing detail', () => {
    const { missing } = quoteDetails({ origin: 'BOM', destination: 'DXB' });
    const text = askMissingText({ name: 'Priya', route: 'BOM → DXB', missing });
    expect(text).toMatch(/^Dear Priya,/);
    expect(text).toContain('for BOM → DXB');
    expect(text).toContain('• Total gross weight (kg)');
    expect(text).toContain('• Incoterms');
    expect(text).not.toContain('origin airport');
  });
});
