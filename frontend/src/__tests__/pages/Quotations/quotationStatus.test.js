import { describe, it, expect } from 'vitest';
import {
  matchesQuotationStatus, quotationSummary, shouldAutoExpire, isPastValidity,
  nextActions, statusLabel, formatPaymentTerms, quotationErrorMessage, QUOTATION_TABS,
} from '../../../pages/dashboard/Quotations/quotationStatus';

const q = (status, extra = {}) => ({ status, ...extra });

describe('quotation status rules', () => {
  it('puts the old REJECTED status in the Declined tab', () => {
    expect(matchesQuotationStatus(q('REJECTED'), 'DECLINED')).toBe(true);
    expect(matchesQuotationStatus(q('DECLINED'), 'DECLINED')).toBe(true);
    expect(matchesQuotationStatus(q('SENT'), 'DECLINED')).toBe(false);
    expect(matchesQuotationStatus(q('SENT'), 'ALL')).toBe(true);
  });

  it('counts every tab, and the counts add up to the total', () => {
    const quotes = ['DRAFT', 'READY_FOR_REVIEW', 'APPROVED', 'CHANGES_REQUESTED', 'SENT', 'VIEWED',
      'ACCEPTED', 'DECLINED', 'REJECTED', 'EXPIRED', 'CANCELLED'].map((s) => q(s));
    const sum = quotationSummary(quotes);
    expect(sum.total_quotations).toBe(11);
    expect(sum.declined_count).toBe(2);
    const tabTotal = QUOTATION_TABS.filter((t) => t.status !== 'ALL').reduce((n, t) => n + sum[t.countKey], 0);
    expect(tabTotal).toBe(sum.total_quotations);
  });

  it('expires only quotes with the customer, after their last valid day', () => {
    const now = new Date(2026, 11, 23, 15, 0); // 23 Dec 2026, afternoon
    expect(isPastValidity('2026-12-23', now)).toBe(false); // valid all of its last day
    expect(isPastValidity('2026-12-22', now)).toBe(true);
    expect(shouldAutoExpire(q('SENT', { valid_until: '2026-12-22' }), now)).toBe(true);
    expect(shouldAutoExpire(q('VIEWED', { valid_until: '2026-12-01' }), now)).toBe(true);
    expect(shouldAutoExpire(q('DRAFT', { valid_until: '2026-12-01' }), now)).toBe(false);
    expect(shouldAutoExpire(q('SENT', { valid_until: null }), now)).toBe(false);
  });

  it('offers the right next step for each status', () => {
    const ids = (s) => nextActions(s).map((a) => a.id);
    expect(ids('DRAFT')).toEqual(['submit', 'cancel']);
    expect(ids('READY_FOR_REVIEW')).toEqual(['approve', 'changes', 'cancel']);
    expect(ids('APPROVED')).toEqual(['send', 'cancel']);
    expect(ids('SENT')).toEqual(['accept', 'decline', 'cancel']);
    expect(ids('ACCEPTED')).toEqual([]);
    expect(nextActions('SENT').find((a) => a.id === 'decline').needsReason).toBe(true);
  });

  it('uses plain words', () => {
    expect(statusLabel('READY_FOR_REVIEW')).toBe('Waiting for approval');
    expect(statusLabel('REJECTED')).toBe('Declined');
    expect(statusLabel('SOMETHING_NEW')).toBe('Something new');
    expect(formatPaymentTerms('NET30')).toBe('Net 30');
    expect(formatPaymentTerms('NET_15')).toBe('Net 15');
    expect(formatPaymentTerms('')).toBe('');
  });

  it('shows the server’s own error message when there is one', () => {
    expect(quotationErrorMessage({ details: { error: { message: 'reason is required' } } })).toBe('reason is required');
    expect(quotationErrorMessage({ details: { error: 'Please give a reason.' } })).toBe('Please give a reason.');
    expect(quotationErrorMessage({ message: 'An error occurred. Please try again.' })).toBe('That did not work. Please try again.');
  });
});
