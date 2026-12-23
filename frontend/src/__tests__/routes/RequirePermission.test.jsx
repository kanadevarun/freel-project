import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { RBACContext } from '../../context/RBACContext';
import RequirePermission from '../../routes/RequirePermission';

function renderWith(perms, gate) {
  const can = (m, a) => perms.includes(`${m}:${a}`);
  return render(
    <RBACContext.Provider value={{ can, hasRole: () => false, hasAnyRole: () => false, roleName: 'SALES', permissionsSet: new Set(perms) }}>
      <MemoryRouter initialEntries={['/dashboard/page']}>
        <Routes>
          <Route path="/dashboard/page" element={gate} />
          <Route path="/dashboard/unauthorized" element={<div>No access</div>} />
        </Routes>
      </MemoryRouter>
    </RBACContext.Provider>,
  );
}

describe('RequirePermission', () => {
  it('renders the page when the user has the permission', () => {
    renderWith(['LEADS:READ'], <RequirePermission module="LEADS"><div>Leads page</div></RequirePermission>);
    expect(screen.getByText('Leads page')).toBeInTheDocument();
  });

  it('redirects to the no-access page without it', () => {
    renderWith(['SHIPMENTS:READ'], <RequirePermission module="FINANCE"><div>Invoices</div></RequirePermission>);
    expect(screen.getByText('No access')).toBeInTheDocument();
    expect(screen.queryByText('Invoices')).not.toBeInTheDocument();
  });

  it('checks the requested action', () => {
    renderWith(['LEADS:READ'], <RequirePermission module="LEADS" action="DELETE"><div>Delete leads</div></RequirePermission>);
    expect(screen.getByText('No access')).toBeInTheDocument();
  });

  it('allows any one of several permissions', () => {
    renderWith(['USERS:READ'], <RequirePermission anyOf={[['SETTINGS', 'READ'], ['USERS', 'READ']]}><div>Settings</div></RequirePermission>);
    expect(screen.getByText('Settings')).toBeInTheDocument();
  });
});
