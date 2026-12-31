import {
  lazy,
} from 'react';
import {
  Routes,
  Route,
  Navigate,
} from 'react-router-dom';
import {
  SPortalLayout,
} from '../../components/layout/SPortalLayout';
import {
  ProtectedRoute,
} from '../../components/common/ProtectedRoute';
import {
  LoginPage,
} from '../../features/auth/LoginPage';
import {
  UnauthorizedPage,
} from '../../features/auth/UnauthorizedPage';

// Primary landing view is eagerly loaded for instant initial render
import {
  DashboardOverview,
} from '../../features/dashboard/DashboardOverview';

// Secondary views are lazily code-split for performance and optimal bundle chunking
const OrganizationsPage = lazy(() => import('../../features/organizations/OrganizationsPage').then((m) => ({ default: m.OrganizationsPage })));
const OrganizationDetailPage = lazy(() => import('../../features/organizations/OrganizationDetailPage').then((m) => ({ default: m.OrganizationDetailPage })));
const SubscriptionsPage = lazy(() => import('../../features/subscriptions/SubscriptionsPage').then((m) => ({ default: m.SubscriptionsPage })));
const UsersPage = lazy(() => import('../../features/users/UsersPage').then((m) => ({ default: m.UsersPage })));
const SettingsPage = lazy(() => import('../../features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const DemoRequestsPage = lazy(() => import('../../features/demo_requests/DemoRequestsPage').then((m) => ({ default: m.DemoRequestsPage })));

export function AppRoutes() {
  return (
    <Routes>
      {/* Public Authentication Routes */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />

      {/* Protected SPortal Administration Shell */}
      <Route
        element={
          <ProtectedRoute>
            <SPortalLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardOverview />} />
        <Route path="organizations" element={<OrganizationsPage />} />
        <Route path="organizations/:organizationId" element={<OrganizationDetailPage />} />
        <Route path="subscriptions" element={<SubscriptionsPage />} />
        <Route
          path="users"
          element={
            <ProtectedRoute requiredPermission="users:view">
              <UsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="organizations/:organizationId/users"
          element={
            <ProtectedRoute requiredPermission="users:view">
              <UsersPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="settings"
          element={
            <ProtectedRoute requiredPermission="settings:view">
              <SettingsPage />
            </ProtectedRoute>
          }
        />
        <Route path="demo-requests" element={<DemoRequestsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
