import { Edit3 } from 'lucide-react';

const fmtDate = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null);

function Section({ title, rows }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="text-sm font-bold text-slate-900 mb-3">{title}</h3>
      <dl className="space-y-2.5 text-sm">
        {rows.map(([label, value, mono]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-slate-500 shrink-0">{label}</dt>
            <dd className={`text-right break-all ${value ? 'text-slate-900' : 'text-slate-400'} ${mono && value ? 'font-mono text-[13px]' : ''}`}>{value || 'Not set'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The company details exactly as stored. Anything missing says "Not set" so staff know what to ask for. */
export function CustomerCompanyView({ org, onEdit }) {
  if (!org) {
    return <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">Company details are not loaded.</div>;
  }
  const address = [org.address, org.city, org.state, org.postal_code, org.country].filter(Boolean).join(', ');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-slate-500">
          What LogisticsHQ has on file for this company. It prints on their quotes and invoices.
          {org.updated_at && <> Last changed {fmtDate(org.updated_at)}.</>}
        </p>
        {onEdit && (
          <button type="button" onClick={onEdit} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0">
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" /> Edit company
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section title="Legal & registration" rows={[
          ['Company name', org.name],
          ['Legal name', org.legal_name],
          ['Company type', org.company_type],
          ['GSTIN', org.tax_number, true],
          ['Registration no. (CIN)', org.registration_number, true],
          ['Industry', org.industry],
        ]} />
        <Section title="Contact" rows={[
          ['Main email', org.primary_email],
          ['Support email', org.support_email],
          ['Phone', org.phone_number],
          ['Website', org.website],
          ['Address', address],
        ]} />
        <Section title="Preferences" rows={[
          ['Currency', org.default_currency],
          ['Time zone', org.default_timezone],
          ['Date format', org.date_format],
        ]} />
        <Section title="Record" rows={[
          ['Company code', org.id ? `ORG-${org.id}` : null, true],
          ['Status', org.status],
          ['Onboarding', org.onboarding_status],
          ['Created', fmtDate(org.created_at)],
        ]} />
      </div>
    </div>
  );
}

export default CustomerCompanyView;
