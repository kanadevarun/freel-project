import { describe, it, expect } from 'vitest';
import { bookingGroup, bookingKpis, matchesBookingFilter } from '../../../pages/dashboard/Bookings/bookingGroups';
import { formatMainStatus } from '../../../pages/dashboard/Bookings/BookingLifecycleCard';

const now = new Date('2026-12-23T00:00:00Z');
const bookings = [
  { status: 'CONFIRMED', etd: '2026-12-26T00:00:00Z' },
  { status: 'CONFIRMED', etd: '2027-02-01T00:00:00Z' },
  { status: 'REQUESTED' },
  { status: 'SUBMITTING' },
  { status: 'PENDING_CARRIER' },
  { status: 'SUBMISSION_UNKNOWN' },
  { status: 'CANCELLED' },
];

describe('booking groups', () => {
  it('puts every status in exactly one group', () => {
    expect(bookingGroup('PENDING_CARRIER')).toBe('WAITING');
    expect(bookingGroup('SUBMITTING')).toBe('WAITING');
    expect(bookingGroup('SOMETHING_NEW')).toBe('WAITING');
    expect(bookingGroup('SUBMISSION_UNKNOWN')).toBe('ATTENTION');
    expect(bookingGroup('REJECTED')).toBe('ATTENTION');
    expect(bookingGroup('CONFIRMED')).toBe('CONFIRMED');
  });

  it('counts add up to the total', () => {
    const k = bookingKpis(bookings, now);
    expect(k.waiting_on_carrier).toBe(3);
    expect(k.needs_attention).toBe(1);
    expect(k.departing_soon).toBe(1);
    expect(k.waiting_on_carrier + k.needs_attention + k.confirmed + k.cancelled + k.draft + k.completed).toBe(k.total_bookings);
  });

  it('filters by tab', () => {
    expect(bookings.filter((b) => matchesBookingFilter(b, 'WAITING', now))).toHaveLength(3);
    expect(bookings.filter((b) => matchesBookingFilter(b, 'ATTENTION', now))).toHaveLength(1);
    expect(bookings.filter((b) => matchesBookingFilter(b, 'DEPARTING_SOON', now))).toHaveLength(1);
    expect(bookings.filter((b) => matchesBookingFilter(b, 'ALL', now))).toHaveLength(7);
  });

  it('labels carrier statuses in plain words, never raw codes', () => {
    expect(formatMainStatus('SUBMISSION_UNKNOWN').label).toBe('Check with carrier');
    expect(formatMainStatus('PENDING_CARRIER').label).toBe('Waiting on carrier');
    expect(formatMainStatus('SOME_NEW_STATE').label).toBe('Some new state');
  });
});
