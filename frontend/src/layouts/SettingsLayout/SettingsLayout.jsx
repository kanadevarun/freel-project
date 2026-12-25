import { Suspense } from 'react';
import RouteFallback from '../../components/RouteFallback';
import { NavLink, Outlet } from 'react-router-dom';
import { 
  Building2, 
  Settings, 
  Users, 
  ShieldCheck, 
  FileText, 
  Truck, 
  Mail, 

  CreditCard, 
} from 'lucide-react';
import { useRBAC } from '../../context/RBACContext';
import './SettingsLayout.css';
import { OCEAN_CARRIERS_ENABLED } from '../../config/features';

export default function SettingsLayout() {
  const { can } = useRBAC();
  const canSettings = can('SETTINGS', 'READ');
  const canUsers = can('USERS', 'READ');

  return (
    <div className="settings-layout">
      
      {/* Settings Navigation Sidebar */}
      <aside className="settings-sidebar">
        <h1 className="settings-sidebar-header">Settings</h1>

        {canSettings && (
          <div className="settings-nav-section">
            <div className="settings-nav-title">YOUR COMPANY</div>
            <ul className="settings-nav-list">
              <li className="settings-nav-item">
                <NavLink to="/dashboard/settings/company-profile" className="settings-nav-link">
                  <Building2 className="settings-nav-icon" />
                  Company profile
                </NavLink>
              </li>
              <li className="settings-nav-item">
                <NavLink to="/dashboard/settings/workspace" className="settings-nav-link">
                  <Settings className="settings-nav-icon" />
                  Preferences
                </NavLink>
              </li>
              <li className="settings-nav-item">
                <NavLink to="/dashboard/settings/subscription" className="settings-nav-link">
                  <CreditCard className="settings-nav-icon" />
                  Plan & billing
                </NavLink>
              </li>
            </ul>
          </div>
        )}
        {canUsers && (
          <div className="settings-nav-section">
            <div className="settings-nav-title">TEAM</div>
            <ul className="settings-nav-list">
              <li className="settings-nav-item">
                <NavLink to="/dashboard/settings/users" className="settings-nav-link">
                  <Users className="settings-nav-icon" />
                  Team members
                </NavLink>
              </li>
              <li className="settings-nav-item">
                <NavLink to="/dashboard/settings/roles" className="settings-nav-link">
                  <ShieldCheck className="settings-nav-icon" />
                  Roles & permissions
                </NavLink>
              </li>
            </ul>
          </div>
        )}
        {canSettings && (
          <div className="settings-nav-section">
            <div className="settings-nav-title">CONNECTIONS</div>
            <ul className="settings-nav-list">
              {OCEAN_CARRIERS_ENABLED && (
                <li className="settings-nav-item">
                  <NavLink to="/dashboard/settings/carrier-integrations" className="settings-nav-link">
                    <Truck className="settings-nav-icon" />
                    Carriers
                  </NavLink>
                </li>
              )}
              <li className="settings-nav-item">
                <NavLink to="/dashboard/settings/email-settings" className="settings-nav-link">
                  <Mail className="settings-nav-icon" />
                  Email
                </NavLink>
              </li>
            </ul>
          </div>
        )}
        {canSettings && (
          <div className="settings-nav-section">
            <div className="settings-nav-title">SECURITY</div>
            <ul className="settings-nav-list">
              <li className="settings-nav-item">
                <NavLink to="/dashboard/settings/audit-logs" className="settings-nav-link">
                  <FileText className="settings-nav-icon" />
                  Activity log
                </NavLink>
              </li>
            </ul>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="settings-content">
        <Suspense fallback={<RouteFallback />}>
          <Outlet />
        </Suspense>
      </div>

    </div>
  );
}
