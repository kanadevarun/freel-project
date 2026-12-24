/**
 * userRole.js — Read a user's role whether it is stored as a plain string
 * ('SUPER_ADMIN', older sessions) or as an object
 * ({ name, display_name, permissions }, from login and the demo user).
 */

/** Role code in upper case, e.g. 'SUPER_ADMIN', or '' if none. */
export function roleCode(user) {
  const role = user?.role;
  if (role && typeof role === 'object') return String(role.name || '').toUpperCase();
  if (typeof role === 'string' && role) return role.toUpperCase();
  return String(user?.role_name || '').toUpperCase();
}

const humanize = (code) =>
  String(code)
    .toLowerCase()
    .split(/[_\s]+/)
    .filter(Boolean)
    // Keep short codes such as CEO, CFO or HR in capitals.
    .map((w) => {
      if (['of', 'and', 'the'].includes(w)) return w;
      if (w.length <= 3) return w.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');

/** Human-readable role for display, e.g. 'Super Admin'. */
export function roleLabel(user, fallback = 'Org Admin') {
  const role = user?.role;
  if (role && typeof role === 'object') return role.display_name || (role.name ? humanize(role.name) : fallback);
  const code = (typeof role === 'string' && role) || user?.role_name;
  if (!code) return fallback;
  return /^[A-Z0-9_]+$/.test(code) ? humanize(code) : code;
}

/** Plain name for a role record or code: 'SUPER_ADMIN' -> 'Super Admin'. */
export function roleNameLabel(nameOrRole, displayName) {
  if (nameOrRole && typeof nameOrRole === 'object') return roleNameLabel(nameOrRole.name, nameOrRole.display_name);
  if (displayName) return displayName;
  if (!nameOrRole) return '';
  return /^[A-Z0-9_]+$/.test(nameOrRole) ? humanize(nameOrRole) : nameOrRole;
}
