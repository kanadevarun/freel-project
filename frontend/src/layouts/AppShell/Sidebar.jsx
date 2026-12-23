import { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  LifeBuoy,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRBAC } from '../../context/RBACContext';
import LogisticsHQLogo from '../../components/Brand/LogisticsHQLogo';
import { dashboardService } from '../../services/dashboardService';
import { notificationCenterService } from '../../services/notificationCenterService';
import { visibleAreas, findLocation } from './navConfig';
import './Sidebar.css';

export default function Sidebar({ isCollapsed = false, onToggleCollapse }) {
  const { user, org, memberRole } = useAuth();
  const { can } = useRBAC();
  const location = useLocation();
  const [stats, setStats] = useState({});
  const areas = visibleAreas(can);
  const current = findLocation(location.pathname, areas);

  useEffect(() => {
    let isMounted = true;
    Promise.all([
      dashboardService.getMissionControl().catch(() => ({})),
      notificationCenterService.getUnreadCount().catch(() => ({ count: 0 })),
    ]).then(([missionRes, notifRes]) => {
      if (isMounted) {
        setStats({
          ...(missionRes?.stats || {}),
          unread_notifications: notifRes?.count || 0,
        });
      }
    });
    return () => { isMounted = false; };
  }, []);

  // Resolve display name and role
  const resolvedName = user?.full_name || (user?.name && !user.name.includes('@') ? user.name : null) || (user?.first_name ? `${user.first_name} ${user.last_name || ''}`.trim() : null) || user?.email || 'User';
  const displayRole = (typeof memberRole === 'object' ? (memberRole?.display_name || memberRole?.name) : memberRole) || 'Super Admin';
  const orgName = org?.name || 'Workspace';
  const userInitials = (resolvedName.charAt(0) || 'U').toUpperCase();

  return (
    <aside
      className={`app-sidebar ${isCollapsed ? 'collapsed' : ''}`}
      aria-label="Freight OS Navigation"
      aria-expanded={!isCollapsed}
    >
      {/* ── Brand Header ── */}
      <div className="sidebar-brand-header">
        <div className="sidebar-brand-logo-area">
          <LogisticsHQLogo
            variant="sidebar"
            showText={!isCollapsed}
            linkTo="/dashboard"
          />
        </div>
        {onToggleCollapse && (
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={onToggleCollapse}
            title={isCollapsed ? 'Expand Sidebar (Ctrl+[)' : 'Collapse Sidebar (Ctrl+[)'}
            aria-label={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {isCollapsed ? <PanelLeftOpen size={16} strokeWidth={2} /> : <PanelLeftClose size={16} strokeWidth={2} />}
          </button>
        )}
      </div>

      {/* ── Organization Selector ── */}
      <div
        className="sidebar-org-selector"
        title={`Current Workspace: ${orgName}`}
        role="button"
        tabIndex={0}
      >
        <div className="sidebar-org-initial-badge" aria-label={orgName}>
          {orgName.charAt(0).toUpperCase()}
        </div>
        {!isCollapsed && (
          <>
            <span className="sidebar-org-title">{orgName}</span>
            <ChevronDown size={14} className="sidebar-org-arrow" />
          </>
        )}
      </div>

      {/* ── Main navigation: one link per area ── */}
      <nav className="sidebar-nav-scroll sidebar-areas" aria-label="Main Navigation">
        {areas.map((area) => {
          const AreaIcon = area.Icon;
          const isActive = current?.area.id === area.id;
          const badgeCount = area.badgeKey ? Number(stats[area.badgeKey]) || 0 : 0;
          return (
            <NavLink
              key={area.id}
              to={area.tabs[0].path}
              end={area.tabs[0].exact}
              className={() => `sidebar-area-link ${isActive ? 'active' : ''}`}
              title={isCollapsed ? `${area.label}${badgeCount > 0 ? ` (${badgeCount})` : ''}` : area.hint}
              aria-label={area.label}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="sidebar-area-icon">
                <AreaIcon size={18} strokeWidth={2} />
              </span>
              {!isCollapsed && <span className="sidebar-area-label">{area.label}</span>}
              {!isCollapsed && badgeCount > 0 && (
                <span className="sidebar-item-badge">{badgeCount}</span>
              )}
              {isCollapsed && badgeCount > 0 && (
                <span className="sidebar-collapsed-badge-dot" />
              )}
            </NavLink>
          );
        })}
      </nav>

      {!isCollapsed && (
        <a className="sidebar-help-link" href="/contact" target="_blank" rel="noreferrer">
          <LifeBuoy size={15} strokeWidth={2} />
          <span>Need help? Contact us</span>
        </a>
      )}

      {/* ── Bottom Profile Card ── */}
      <div
        className="sidebar-footer-profile"
        title={`${resolvedName} (${displayRole})`}
        role="button"
        tabIndex={0}
      >
        <div className="sidebar-user-avatar">
          {userInitials}
        </div>
        {!isCollapsed && (
          <>
            <div className="sidebar-user-details">
              <span className="sidebar-user-name">{resolvedName}</span>
              <span className="sidebar-user-role">{displayRole}</span>
            </div>
            <ChevronDown size={14} className="sidebar-user-chevron" />
          </>
        )}
      </div>
    </aside>
  );
}
