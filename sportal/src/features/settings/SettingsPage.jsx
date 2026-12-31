import { useEffect, useState } from 'react';
import { User, FileText, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { PageHeader } from '../../components/common/PageHeader';
import EmptyState from '../../components/common/EmptyState';
import { sportalService } from '../../services/sportalService';

const inputCls = 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600';

/** Your own staff profile and a log of recent staff actions in the portal. */
export function SettingsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ first_name: '', last_name: '' });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await sportalService.getSettingsOverview();
      setData(res);
      setForm({ first_name: res?.user?.first_name || '', last_name: res?.user?.last_name || '' });
    } catch (err) {
      toast.error(`Could not load settings: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await sportalService.updateInternalUserProfile({ first_name: form.first_name.trim(), last_name: form.last_name.trim() });
      toast.success('Profile saved');
      load();
    } catch (err) {
      toast.error(`Could not save: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const user = data?.user || {};
  const role = data?.role || {};
  const audits = data?.recent_audits || [];

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Settings"
        description="Your staff profile, and what the LogisticsHQ team has changed recently."
        primaryAction={{ label: 'Refresh', icon: RefreshCw, onClick: load }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <form onSubmit={save} className="lg:col-span-1 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900"><User className="w-4 h-4 text-blue-600" aria-hidden="true" />Your profile</h2>
          <label className="block text-sm">
            <span className="block font-semibold text-slate-700 mb-1">First name</span>
            <input className={inputCls} value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} disabled={loading} />
          </label>
          <label className="block text-sm">
            <span className="block font-semibold text-slate-700 mb-1">Last name</span>
            <input className={inputCls} value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} disabled={loading} />
          </label>
          <dl className="text-sm space-y-2 border-t border-slate-100 pt-3">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Email</dt><dd className="text-slate-900 truncate">{user.email || '—'}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Role</dt><dd className="text-slate-900">{role.display_name || '—'}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Status</dt><dd className="text-slate-900">{user.status || '—'}</dd></div>
          </dl>
          {role.permissions?.length > 0 && (
            <details className="text-xs text-slate-600">
              <summary className="cursor-pointer font-semibold text-slate-700">What your role can do ({role.permissions.length})</summary>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {role.permissions.map((p) => <li key={p} className="px-2 py-0.5 rounded bg-slate-100 font-mono">{p}</li>)}
              </ul>
            </details>
          )}
          <button type="submit" disabled={saving || loading} className="w-full px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50">
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </form>

        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-3"><FileText className="w-4 h-4 text-blue-600" aria-hidden="true" />Recent staff activity</h2>
          {loading ? (
            <p className="text-sm text-slate-500 py-6 text-center">Loading…</p>
          ) : audits.length === 0 ? (
            <EmptyState compact title="Nothing recorded yet" description="Onboarding a customer, inviting a user or changing a plan shows up here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                    <th className="py-2 pr-3 font-semibold">When</th>
                    <th className="py-2 pr-3 font-semibold">Who</th>
                    <th className="py-2 font-semibold">What happened</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {audits.map((a) => (
                    <tr key={a.id} className="align-top">
                      <td className="py-2 pr-3 whitespace-nowrap text-slate-500">{new Date(a.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                      <td className="py-2 pr-3 whitespace-nowrap text-slate-800">{a.actor_name || '—'}</td>
                      <td className="py-2 text-slate-800">{a.description || a.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default SettingsPage;
