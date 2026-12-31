import { RefreshCw, UserPlus } from 'lucide-react';
import { StatusBadge } from '../../components/common/StatusBadge';
import EmptyState from '../../components/common/EmptyState';

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const btn = 'rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50';

/** Everyone at this customer who can log in. Invitations not yet accepted are on the Users & Invites page. */
export function CustomerUsersView({ users = [], onRefresh, onInviteUser, onViewUserDetails, onChangeUserRole, onToggleUserStatus }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">{users.length} {users.length === 1 ? 'person' : 'people'} can log in. Invitations not accepted yet are under Users &amp; Invites.</p>
        <div className="flex gap-2 shrink-0">
          {onRefresh && (
            <button type="button" onClick={onRefresh} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh
            </button>
          )}
          {onInviteUser && (
            <button type="button" onClick={onInviteUser} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> Invite user
            </button>
          )}
        </div>
      </div>

      {users.length === 0 ? (
        <EmptyState title="No users yet" description="Invite the company's admin. They can then add their own team." primaryAction={onInviteUser ? { label: 'Invite user', onClick: onInviteUser } : undefined} />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500 border-b border-slate-200 bg-slate-50">
                <th className="px-4 py-2.5 font-semibold">Name</th>
                <th className="px-4 py-2.5 font-semibold">Role</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
                <th className="px-4 py-2.5 font-semibold">Joined</th>
                <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const active = (u.status || '').toUpperCase() === 'ACTIVE';
                return (
                  <tr key={u.user_id || u.id || u.email}>
                    <td className="px-4 py-2.5">
                      <span className="block font-semibold text-slate-900">{u.full_name || '—'}</span>
                      <span className="block text-xs text-slate-500">{u.email}</span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{u.role_name || '—'}</td>
                    <td className="px-4 py-2.5">{u.status ? <StatusBadge status={u.status} /> : '—'}</td>
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{fmtDate(u.created_at)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1.5">
                        {onViewUserDetails && <button type="button" className={btn} onClick={() => onViewUserDetails(u)}>Details</button>}
                        {onChangeUserRole && <button type="button" className={btn} onClick={() => onChangeUserRole(u)}>Change role</button>}
                        {onToggleUserStatus && <button type="button" className={btn} onClick={() => onToggleUserStatus(u)}>{active ? 'Suspend' : 'Activate'}</button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default CustomerUsersView;
