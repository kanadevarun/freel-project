// Booking status groups. Mirrors the backend (spec.BookingAttentionStatuses /
// BookingSettledStatuses): every booking falls in exactly one group.
export const ATTENTION_STATUSES = ['SUBMISSION_UNKNOWN', 'AMBIGUOUS_TIMEOUT', 'FAILED', 'REJECTED', 'DECLINED'];
export const SETTLED_STATUSES = ['DRAFT', 'CONFIRMED', 'COMPLETED', 'CANCELLED'];

export function bookingGroup(status) {
  const s = String(status || '').toUpperCase();
  if (ATTENTION_STATUSES.includes(s)) return 'ATTENTION';
  if (SETTLED_STATUSES.includes(s)) return s;
  return 'WAITING';
}

export function isDepartingSoon(booking, now = new Date()) {
  if (String(booking?.status || '').toUpperCase() !== 'CONFIRMED' || !booking?.etd) return false;
  const etd = new Date(booking.etd);
  if (Number.isNaN(etd.getTime())) return false;
  const diff = etd.getTime() - now.getTime();
  return diff >= 0 && diff <= 7 * 24 * 60 * 60 * 1000;
}

export function matchesBookingFilter(booking, filter, now = new Date()) {
  const f = String(filter || 'ALL').toUpperCase();
  if (f === 'ALL') return true;
  if (f === 'DEPARTING_SOON') return isDepartingSoon(booking, now);
  if (f === 'WAITING' || f === 'PENDING_ACTION') return bookingGroup(booking?.status) === 'WAITING';
  if (f === 'ATTENTION') return bookingGroup(booking?.status) === 'ATTENTION';
  return String(booking?.status || '').toUpperCase() === f;
}

export function bookingKpis(bookings, now = new Date()) {
  const list = bookings || [];
  const count = (fn) => list.filter(fn).length;
  const is = (st) => (b) => String(b.status || '').toUpperCase() === st;
  return {
    total_bookings: list.length,
    draft: count(is('DRAFT')),
    requested: count(is('REQUESTED')),
    pending_confirmation: count(is('PENDING_CONFIRMATION')),
    confirmed: count(is('CONFIRMED')),
    completed: count(is('COMPLETED')),
    cancelled: count(is('CANCELLED')),
    departing_soon: count((b) => isDepartingSoon(b, now)),
    waiting_on_carrier: count((b) => bookingGroup(b.status) === 'WAITING'),
    needs_attention: count((b) => bookingGroup(b.status) === 'ATTENTION'),
  };
}
