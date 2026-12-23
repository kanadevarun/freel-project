import { Navigate } from 'react-router-dom';
import { useRBAC } from '../context/RBACContext';

/** Opens the first settings page the user can see: Roles for admins and HR, otherwise Company Profile. */
export default function SettingsIndex() {
  const { can } = useRBAC();
  return <Navigate to={can('USERS', 'READ') ? 'roles' : 'company-profile'} replace />;
}
