import api from './api';

// The company details printed on invoices, debit notes, quotations and
// documents. The PDF makers read them from localStorage ('freel_org'); this
// fills it from Settings > Company Profile when the dashboard opens.
export const COMPANY_PROFILE_KEY = 'freel_org';

export async function refreshCompanyProfile() {
  try {
    const profile = await api.get('/api/v1/organizations/profile');
    const org = profile?.org || profile;
    if (org && (org.name || org.legal_name)) {
      localStorage.setItem(COMPANY_PROFILE_KEY, JSON.stringify(org));
    } else {
      localStorage.removeItem(COMPANY_PROFILE_KEY);
    }
  } catch {
    // Keep whatever was there; the PDFs then show "Not set" for missing details.
  }
}

export function clearCompanyProfile() {
  try {
    localStorage.removeItem(COMPANY_PROFILE_KEY);
  } catch {
    // ignore
  }
}
