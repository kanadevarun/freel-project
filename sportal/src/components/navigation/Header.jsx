import {
  useState,
  useRef,
  useEffect,
} from 'react';
import {
  LogOut,
  ChevronDown,
  UserCheck,
} from 'lucide-react';
import {
  useAuth,
} from '../../contexts/AuthContext';


export function Header() {
  const { user, org, role, logout } = useAuth();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  // Close the profile menu on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const displayName = user?.full_name || (user?.email ? user.email.split('@')[0] : 'Administrator');
  const roleLabel = role?.display_name || role?.name || 'Platform Super Admin';
  const initial = displayName ? displayName.charAt(0).toUpperCase() : 'A';

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-6 sm:px-8 flex items-center justify-between sticky top-0 z-20 shadow-2xs">
      {/* Title / Portal Identification */}
      <div className="flex items-center space-x-3">
        <div className="flex flex-col">
          <span className="text-base font-bold text-slate-900 leading-none">SPortal</span>
          <span className="text-[11px] text-slate-400 mt-1">LogisticsHQ team only</span>
        </div>
      </div>

      <div className="flex-1" />

      {/* User Actions & Profile matching sportalDashboard.png */}
      <div className="flex items-center space-x-5">
        <div className="relative" ref={dropdownRef}>
          <button
            id="sportal-user-profile-menu-button"
            type="button"
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center space-x-2.5 pl-3 border-l border-slate-200 cursor-pointer text-left hover:opacity-90 transition-opacity"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white font-bold flex items-center justify-center text-xs shadow-xs">
              {initial}
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-slate-900 leading-tight flex items-center gap-1">
                {displayName}
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </span>
              <span className="text-[10px] text-slate-500 font-medium">{roleLabel}</span>
            </div>
          </button>

          {/* Interactive Dropdown */}
          {dropdownOpen && (
            <div className="absolute right-0 mt-2.5 w-64 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg shadow-slate-900/10 z-50 animate-fade-in">
              {/* Profile Card Header */}
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100 mb-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 mb-1">
                  <UserCheck className="w-3.5 h-3.5" />
                  Authenticated Staff
                </div>
                <div className="font-semibold text-xs text-slate-900 truncate">{displayName}</div>
                <div className="text-[11px] text-slate-500 truncate">{user?.email || 'internal@logisticshq.in'}</div>

                <div className="mt-2 pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Org:</span>
                  <span className="font-medium text-slate-800 truncate max-w-[130px]">
                    {org?.name || 'LogisticsHQ HQ'}
                  </span>
                </div>
              </div>

              {/* Actions */}
              <button
                id="sportal-logout-button"
                type="button"
                onClick={() => {
                  setDropdownOpen(false);
                  logout();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out of SPortal
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
