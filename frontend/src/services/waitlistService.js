/**
 * waitlistService.js — "Notify me when this launches" sign-ups.
 *
 * Sign-ups are stored through the public demo-requests endpoint, tagged with
 * services = 'WAITLIST', so they land in the same SPortal inbox as demo
 * requests without a separate backend table. The message names the page.
 */
import api from './api';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email) {
  return EMAIL_RE.test(String(email || '').trim());
}

export async function joinWaitlist({ email, pageTitle, pagePath }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    throw { code: 'INVALID_EMAIL', message: 'Please enter a valid email address.' };
  }

  const title = pageTitle || 'Trade Intelligence';
  const payload = {
    full_name: cleanEmail.split('@')[0],
    email: cleanEmail,
    company_name: 'Not provided (waitlist)',
    message: `Waitlist: notify me when "${title}" launches${pagePath ? ` (${pagePath})` : ''}`,
    services: 'WAITLIST',
    source: 'WEBSITE_WAITLIST',
  };

  return api.post('/api/v1/demo-requests', payload);
}

export default { joinWaitlist, isValidEmail };
