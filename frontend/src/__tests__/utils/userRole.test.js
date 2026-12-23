import { describe, it, expect } from 'vitest';
import { roleCode, roleLabel } from '../../utils/userRole';

describe('userRole', () => {
  it('reads a role object', () => {
    const user = { role: { name: 'super_admin', display_name: 'Super Admin', permissions: ['*'] } };
    expect(roleCode(user)).toBe('SUPER_ADMIN');
    expect(roleLabel(user)).toBe('Super Admin');
  });

  it('reads a plain string role', () => {
    expect(roleCode({ role: 'finance' })).toBe('FINANCE');
    expect(roleLabel({ role: 'OPERATIONS_MANAGER' })).toBe('Operations Manager');
    expect(roleLabel({ role: 'Head of Sales' })).toBe('Head of Sales');
  });

  it('falls back to role_name, then the default', () => {
    expect(roleLabel({ role_name: 'SALES' })).toBe('Sales');
    expect(roleLabel({})).toBe('Org Admin');
    expect(roleLabel(null, 'Member')).toBe('Member');
    expect(roleCode(null)).toBe('');
  });

  it('uses the role code when there is no display name', () => {
    expect(roleLabel({ role: { name: 'CEO' } })).toBe('CEO');
    expect(roleLabel({ role: 'HEAD_OF_SALES' })).toBe('Head of Sales');
  });
});
