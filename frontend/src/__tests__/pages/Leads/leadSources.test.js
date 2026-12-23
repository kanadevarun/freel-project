import { describe, it, expect } from 'vitest';
import { LEAD_SOURCES, sourceLabel, sourceOptions } from '../../../pages/dashboard/Leads/leadSources';

describe('lead sources', () => {
  it('labels known values and older codes in plain words', () => {
    expect(sourceLabel('EMAIL')).toBe('Email enquiry');
    expect(sourceLabel('Trade Show')).toBe('Trade show');
    expect(sourceLabel('INBOUND_EMAIL')).toBe('Inbound email');
    expect(sourceLabel('PARTNER_REFERRAL')).toBe('Partner referral');
    expect(sourceLabel(null)).toBe('');
  });

  it('keeps a saved source selectable even when it is not in the standard list', () => {
    const opts = sourceOptions('INBOUND_WEB');
    expect(opts.map((o) => o.value)).toContain('INBOUND_WEB');
    expect(opts.find((o) => o.value === 'INBOUND_WEB').label).toBe('Inbound web');
  });

  it('includes sources already in use without duplicates', () => {
    const opts = sourceOptions(['Website', 'INBOUND_EMAIL', 'INBOUND_EMAIL', null], '');
    const values = opts.map((o) => o.value);
    expect(values.filter((v) => v === 'INBOUND_EMAIL')).toHaveLength(1);
    expect(values.filter((v) => v === 'Website')).toHaveLength(1);
    expect(opts).toHaveLength(LEAD_SOURCES.length + 1);
  });

  it('offers the value the backend saves for leads created from email', () => {
    expect(LEAD_SOURCES.map((s) => s.value)).toContain('EMAIL');
  });
});
