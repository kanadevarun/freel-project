import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Inbox, Building2, CreditCard, Wallet, RefreshCw, ArrowRight } from 'lucide-react';
import { PageHeader } from '../../components/common/PageHeader';
import { KpiCard } from '../../components/common/KpiCard';
import EmptyState from '../../components/common/EmptyState';
import { sportalService } from '../../services/sportalService';

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtMoney = (n, cur) => new Intl.NumberFormat(undefined, { style: 'currency', currency: cur || 'USD', maximumFractionDigits: 0 }).format(n || 0);
const itemsOf = (res) => res?.items || res?.data?.items || (Array.isArray(res) ? res : []);

function Panel({ title, to, linkLabel, children }) {
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-bold text-slate-900">{title}</h2>
        {to && (
          <Link to={to} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline">
            {linkLabel} <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** Home page for the LogisticsHQ team: only real counts from the database, and what needs doing next. */
export function DashboardOverview() {
  const [overview, setOverview] = useState(null);
  const [demos, setDemos] = useState({ items: [], total: 0 });
  const [orgs, setOrgs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, demoRes, recent] = await Promise.all([
        sportalService.getOverview(),
        sportalService.listDemoRequests({ status: 'NEW', limit: 5 }),
        sportalService.getRecentOrganizations(6),
      ]);
      setOverview(ov);
      setDemos({ items: itemsOf(demoRes), total: demoRes?.total ?? demoRes?.data?.total ?? itemsOf(demoRes).length });
      setOrgs(itemsOf(recent));
    } catch (err) {
      setError(err.message || 'Could not load the dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const ov = overview || {};
  const renewals = ov.upcoming_renewals || [];
  const show = (n) => (loading ? '…' : n ?? 0);

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Dashboard"
        description="New demo requests, customers and subscriptions, straight from the database."
        primaryAction={{ label: 'Refresh', icon: RefreshCw, onClick: load }}
      />

      {error && (
        <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error} <button type="button" onClick={load} className="ml-2 font-semibold underline">Try again</button>
        </div>
      )}

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <KpiCard title="New demo requests" value={show(demos.total)} subtitle="Waiting for a reply" icon={Inbox} variant="amber" to="/demo-requests" />
        <KpiCard title="Customers" value={show(ov.total_organizations)} subtitle={`${ov.active_customers ?? 0} active`} icon={Building2} variant="blue" to="/organizations" />
        <KpiCard title="Paid subscriptions" value={show(ov.active_subscriptions)} subtitle={`${ov.trialing_subscriptions ?? 0} on trial · ${ov.past_due_subscriptions ?? 0} overdue`} icon={CreditCard} variant="emerald" to="/subscriptions" />
        <KpiCard title="Monthly revenue" value={loading ? '…' : fmtMoney(ov.monthly_recurring_rev, ov.currency)} subtitle="From active subscriptions" icon={Wallet} variant="purple" to="/subscriptions" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Panel title="New demo requests" to="/demo-requests" linkLabel="All requests">
          {!loading && demos.items.length === 0 ? (
            <EmptyState compact title="No new requests" description="Requests from the website's Request a demo form appear here." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {demos.items.map((d) => (
                <li key={d.id}>
                  <Link to="/demo-requests" className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50 -mx-2 px-2 rounded-lg">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-slate-900 truncate">{d.company_name}</span>
                      <span className="block text-xs text-slate-500 truncate">{d.full_name} · {d.email}</span>
                    </span>
                    <span className="text-xs text-slate-500 whitespace-nowrap">{fmtDate(d.created_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Newest customers" to="/organizations" linkLabel="All customers">
          {!loading && orgs.length === 0 ? (
            <EmptyState compact title="No customers yet" description="Onboard a demo request to create the first one." />
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-3 font-semibold">Company</th>
                  <th className="py-2 pr-3 font-semibold">Plan</th>
                  <th className="py-2 pr-3 font-semibold text-right">Users</th>
                  <th className="py-2 font-semibold text-right">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orgs.map((o) => (
                  <tr key={o.id}>
                    <td className="py-2 pr-3 max-w-0 w-1/2">
                      <Link to={`/organizations/${o.id}`} className="block truncate font-semibold text-blue-700 hover:underline">{o.name}</Link>
                    </td>
                    <td className="py-2 pr-3 text-slate-700 whitespace-nowrap">{o.plan_name || 'No plan'}</td>
                    <td className="py-2 pr-3 text-slate-700 text-right">{o.user_count ?? 0}</td>
                    <td className="py-2 text-slate-500 text-right whitespace-nowrap">{fmtDate(o.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        {renewals.length > 0 && (
          <div className="lg:col-span-2">
            <Panel title="Renewals in the next 30 days" to="/subscriptions" linkLabel="Subscriptions">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                    <th className="py-2 pr-3 font-semibold">Company</th>
                    <th className="py-2 pr-3 font-semibold">Plan</th>
                    <th className="py-2 pr-3 font-semibold text-right">Amount</th>
                    <th className="py-2 pr-3 font-semibold text-right">Renews</th>
                    <th className="py-2 font-semibold text-right">Auto-renew</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {renewals.map((r) => (
                    <tr key={r.org_id}>
                      <td className="py-2 pr-3"><Link to={`/organizations/${r.org_id}`} className="font-semibold text-blue-700 hover:underline">{r.org_name}</Link></td>
                      <td className="py-2 pr-3 text-slate-700">{r.plan_name}</td>
                      <td className="py-2 pr-3 text-right text-slate-700">{fmtMoney(r.amount, r.currency)}</td>
                      <td className="py-2 pr-3 text-right text-slate-700 whitespace-nowrap">{fmtDate(r.current_period_end)} <span className="text-slate-500">({r.days_left}d)</span></td>
                      <td className="py-2 text-right text-slate-700">{r.auto_renew ? 'On' : 'Off'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>
        )}
      </div>
    </div>
  );
}

export default DashboardOverview;
