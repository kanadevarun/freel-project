import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TopBar from '../../layouts/AppShell/TopBar';
import { dashboardService } from '../../services/dashboardService';
import { searchService } from '../../services/searchService';

// Mock dashboard and search services
vi.mock('../../services/dashboardService', () => ({
  dashboardService: {
    getMissionControl: vi.fn().mockResolvedValue({
      data: {
        attention_items: [
          {
            id: 'notif-1',
            title: 'Invoice Due',
            subtitle: 'INV-2026-0012 is pending approval',
            priority: 'HIGH',
            category: 'FINANCE',
            timestamp: '10m ago',
            action_url: '/dashboard/finance',
          },
        ],
        date_range: {
          label: 'Aug 9 – Aug 15, 2026',
          comparison_label: 'vs last 7 days',
        },
      },
    }),
  },
}));

vi.mock('../../services/searchService', () => ({
  searchService: {
    globalSearch: vi.fn().mockResolvedValue({
      data: {
        data: {
          query: 'BK',
          total_matches: 2,
          groups: [
            {
              category: 'BOOKING',
              category_label: 'Bookings',
              count: 2,
              items: [
                {
                  id: 'bk-1',
                  category: 'BOOKING',
                  title: 'BK-QA-1787840980',
                  subtitle: 'Maersk Line • INNSA ➔ NLRTM',
                  badge: 'Confirmed',
                  badge_type: 'success',
                  url: '/dashboard/bookings/7',
                },
              ],
            },
          ],
        },
      },
    }),
  },
}));

// Mock Auth Context
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      first_name: 'Varun',
      last_name: 'Kanade',
      email: 'varunkanade3456@gmail.com',
      role: 'Org Admin',
      org_name: 'ABC FreightForwarding',
    },
    logout: vi.fn(),
  }),
}));

describe('TopBar Global Header Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('greets the user by first name on Home and keeps search', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <TopBar />
      </MemoryRouter>
    );

    expect(screen.getByText(/Good (morning|afternoon|evening), Varun/)).toBeInTheDocument();
    expect(screen.getByText(/Here is what needs your attention today/)).toBeInTheDocument();
    expect(screen.getByText(/Search shipments, RFQs, bookings, invoices.../i)).toBeInTheDocument();
    // The date range only affects the business overview, so it is hidden here.
    expect(screen.queryByText(/Aug 9 – Aug 15, 2026/i)).not.toBeInTheDocument();
  });

  it('names the page in plain words and shows the date range on the business overview', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/dashboard/rfqs']}>
        <TopBar />
      </MemoryRouter>
    );
    expect(screen.getByText('Enquiries (RFQs)')).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={['/dashboard/overview']}>
        <TopBar />
      </MemoryRouter>
    );
    expect(await screen.findByText(/Aug 9 – Aug 15, 2026/i)).toBeInTheDocument();
  });

  it('opens and closes global search command palette with keyboard shortcut and mouse clicks', async () => {
    render(
      <BrowserRouter>
        <TopBar />
      </BrowserRouter>
    );

    const searchTrigger = document.getElementById('global-search-trigger');
    expect(searchTrigger).toBeInTheDocument();

    // Click search trigger
    fireEvent.click(searchTrigger);
    expect(screen.getByPlaceholderText(/Search across shipments, bookings, RFQs, customers, invoices, tracking.../i)).toBeInTheDocument();

    // Escape closes modal
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByPlaceholderText(/Search across shipments, bookings, RFQs, customers, invoices, tracking.../i)).not.toBeInTheDocument();
    });
  });

  it('executes global search and displays categorized matches with direct navigation links', async () => {
    render(
      <BrowserRouter>
        <TopBar />
      </BrowserRouter>
    );

    // Open Search
    const searchTrigger = document.getElementById('global-search-trigger');
    fireEvent.click(searchTrigger);

    const input = screen.getByPlaceholderText(/Search across shipments, bookings, RFQs, customers, invoices, tracking.../i);
    fireEvent.change(input, { target: { value: 'BK' } });

    await waitFor(() => {
      expect(screen.getByText('BK-QA-1787840980')).toBeInTheDocument();
      expect(screen.getByText(/Maersk Line • INNSA ➔ NLRTM/i)).toBeInTheDocument();
    });
  });

  it('opens the profile menu with the user details and sign out', async () => {
    render(
      <BrowserRouter>
        <TopBar />
      </BrowserRouter>
    );

    expect(screen.queryByRole('button', { name: /Language & Region Settings/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /User Account Menu/i }));
    expect(screen.getByText('varunkanade3456@gmail.com')).toBeInTheDocument();
    expect(screen.getByText('Org Admin')).toBeInTheDocument();
    expect(screen.getByText(/Sign out of LogisticsHQ/i)).toBeInTheDocument();
  });
});
