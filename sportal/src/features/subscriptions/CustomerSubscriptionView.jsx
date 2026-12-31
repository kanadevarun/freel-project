import { RefreshCw, CreditCard } from 'lucide-react';
import { StatusBadge } from '../../components/common/StatusBadge';
import EmptyState from '../../components/common/EmptyState';

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : null);
const fmtMoney = (n, cur) => new Intl.NumberFormat(undefined, { style: 'currency', currency: cur || 'USD' }).format(n || 0);
const limitText = (v) => (v === -1 || v === '-1' ? 'Unlimited' : String(v));
const label = (k) => k.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function Row({ name, value }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-slate-500">{name}</dt>
      <dd className={value ? 'text-slate-900 text-right' : 'text-slate-400 text-right'}>{value || 'Not set'}</dd>
    </div>
  );
}

/** The customer's subscription as stored: plan, period, renewal and its change history. Nothing is filled in when missing. */
export function CustomerSubscriptionView({ subscription, onRefresh, onChangePlan, onToggleAutoRenew }) {
  const sub = subscription || {};

  if (!sub.plan_name) {
    return (
      <EmptyState
        icon={CreditCard}
        title="No plan yet"
        description="This customer isn't on a plan. Pick one to start their subscription."
        primaryAction={onChangePlan ? { label: 'Choose a plan', onClick: onChangePlan } : undefined}
      />
    );
  }

  const limits = Object.entries(sub.limits || {});
  const history = sub.history || [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-2">
        {onRefresh && (
          <button type="button" onClick={onRefresh} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh
          </button>
        )}
        {onChangePlan && (
          <button type="button" onClick={onChangePlan} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">Change plan</button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Plan</p>
              <p className="text-xl font-bold text-slate-900 mt-1">{sub.plan_name}</p>
            </div>
            {sub.status && <StatusBadge status={sub.status} />}
          </div>
          {sub.plan_description && <p className="text-sm text-slate-600 mt-2">{sub.plan_description}</p>}
          <p className="text-lg font-bold text-slate-900 mt-4">
            {fmtMoney(sub.amount, sub.currency)} <span className="text-sm font-medium text-slate-500">/ {sub.billing_cycle === 'annual' || sub.billing_cycle === 'yearly' ? 'year' : 'month'}</span>
          </p>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Period & renewal</h3>
          <dl className="space-y-2.5 text-sm">
            <Row name="Started" value={fmtDate(sub.current_period_start)} />
            <Row name="Renews" value={fmtDate(sub.current_period_end) && `${fmtDate(sub.current_period_end)}${sub.days_until_renewal != null ? ` (${sub.days_until_renewal} days)` : ''}`} />
            <Row name="Billing" value={sub.billing_cycle && label(sub.billing_cycle)} />
            <Row name="Payment" value={sub.payment_status && label(sub.payment_status.toLowerCase())} />
            {sub.cancel_at_period_end && <p className="text-xs font-semibold text-amber-700">Cancels at the end of this period.</p>}
          </dl>
          {onToggleAutoRenew && (
            <label className="mt-4 flex items-center justify-between gap-3 text-sm border-t border-slate-100 pt-3 cursor-pointer">
              <span className="text-slate-700 font-semibold">Auto-renew</span>
              <input type="checkbox" checked={!!sub.auto_renew} onChange={onToggleAutoRenew} className="h-4 w-4 accent-blue-600" />
            </label>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-3">What the plan includes</h3>
          {limits.length === 0 && !(sub.features || []).length ? (
            <p className="text-sm text-slate-400">No limits or features are set on this plan.</p>
          ) : (
            <>
              <dl className="space-y-2 text-sm">
                {limits.map(([k, v]) => <Row key={k} name={label(k)} value={limitText(v)} />)}
              </dl>
              {(sub.features || []).length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {sub.features.map((f) => <li key={f} className="px-2 py-0.5 rounded bg-slate-100 text-xs text-slate-700">{f}</li>)}
                </ul>
              )}
            </>
          )}
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Subscription history</h3>
        {history.length === 0 ? (
          <p className="text-sm text-slate-400">No changes recorded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {history.map((h) => (
              <li key={h.id} className="flex justify-between gap-4 py-2">
                <span className="text-slate-800">{h.description || h.action}{h.actor && <span className="text-slate-500"> · {h.actor}</span>}</span>
                <span className="text-slate-500 whitespace-nowrap">{fmtDate(h.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-slate-400 mt-3">Invoices for LogisticsHQ subscriptions aren't built yet, so none are shown here.</p>
      </section>
    </div>
  );
}

export default CustomerSubscriptionView;
