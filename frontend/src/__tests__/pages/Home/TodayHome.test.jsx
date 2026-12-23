import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RBACContext } from '../../../context/RBACContext';
import TodayHome from '../../../pages/dashboard/Home/TodayHome';
import { dashboardService } from '../../../services/dashboardService';

vi.mock('../../../services/dashboardService', () => ({
  dashboardService: { getMissionControl: vi.fn() },
}));

function renderAs(perms) {
  const can = perms === '*' ? () => true : (m, a) => perms.includes(`${m}:${a}`);
  return render(
    <RBACContext.Provider value={{ can, hasRole: () => false, hasAnyRole: () => false }}>
      <MemoryRouter><TodayHome /></MemoryRouter>
    </RBACContext.Provider>,
  );
}

const response = {
  organization: { default_currency: 'USD' },
  stats: { open_rfqs: 2, active_shipments: 1, outstanding_amount: 1200 },
  shipment_status: { with_problems: 1 },
  invoice_summary: { paid_this_month_amount: 300 },
  active_shipments: [{ id: 9, shipment_no: 'BK-1', customer: 'Tata', origin: 'INNSA', destination: 'USLAX', status: 'IN_TRANSIT', status_display: 'In Transit', eta: '2026-03-25' }],
  recent_activity: [{ id: 'a1', title: 'New RFQ received', subtitle: 'Tata', timestamp: '2026-03-01' }],
};

describe('TodayHome', () => {
  beforeEach(() => vi.mocked(dashboardService.getMissionControl).mockReset());

  it('shows quick actions, numbers, to-dos and shipments from the backend', async () => {
    vi.mocked(dashboardService.getMissionControl).mockResolvedValue(response);
    renderAs('*');
    expect(screen.getByText('New enquiry')).toBeInTheDocument();
    expect(await screen.findByText('1 shipment has a problem')).toBeInTheDocument();
    expect(screen.getByText('2 enquiries are waiting for a quote')).toBeInTheDocument();
    expect(screen.getByText('Open enquiries')).toBeInTheDocument();
    expect(screen.getByText('BK-1').closest('a')).toHaveAttribute('href', '/dashboard/shipments/9');
    expect(screen.getByText('Waiting for payment')).toBeInTheDocument();
  });

  it('hides money and billing actions without finance access', async () => {
    vi.mocked(dashboardService.getMissionControl).mockResolvedValue(response);
    renderAs(['RFQS:READ', 'RFQS:CREATE', 'SHIPMENTS:READ']);
    await screen.findByText('Shipments on the move', { selector: 'h2' });
    expect(screen.queryByText('Waiting for payment')).not.toBeInTheDocument();
    expect(screen.queryByText('New invoice')).not.toBeInTheDocument();
    expect(screen.queryByText('Add customer')).not.toBeInTheDocument();
  });

  it('says so plainly when nothing needs attention', async () => {
    vi.mocked(dashboardService.getMissionControl).mockResolvedValue({ stats: {}, shipment_status: {} });
    renderAs('*');
    expect(await screen.findByText(/All clear/)).toBeInTheDocument();
  });

  it('offers a retry when the backend fails', async () => {
    vi.mocked(dashboardService.getMissionControl).mockRejectedValueOnce({ status: 503 });
    renderAs('*');
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t load/);
    expect(screen.getByRole('button', { name: /Try again/ })).toBeInTheDocument();
  });
});
