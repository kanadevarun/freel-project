import { describe, it, expect } from 'vitest';
import { tagOffers, quoteReplyText, companyFromEmail } from '../../../pages/dashboard/Communications/emailFlow';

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
