import PropTypes from 'prop-types';
import { Navigate } from 'react-router-dom';
import { useRBAC } from '../context/RBACContext';

/**
 * Renders its children only when the signed-in user has the permission.
 * Otherwise it sends them to the workspace "no access" page, so typing a URL
 * can't open a page the sidebar keeps locked.
 *
 *   <RequirePermission module="LEADS"><LeadsPage /></RequirePermission>
 *   <RequirePermission anyOf={[['SETTINGS', 'READ'], ['USERS', 'READ']]}>…
 */
export default function RequirePermission({ module, action = 'READ', anyOf, children }) {
  const { can } = useRBAC();
  const allowed = anyOf ? anyOf.some(([m, a]) => can(m, a)) : can(module, action);
  return allowed ? children : <Navigate to="/dashboard/unauthorized" replace />;
}

RequirePermission.propTypes = {
  module: PropTypes.string,
  action: PropTypes.string,
  anyOf: PropTypes.arrayOf(PropTypes.arrayOf(PropTypes.string)),
  children: PropTypes.node,
};
