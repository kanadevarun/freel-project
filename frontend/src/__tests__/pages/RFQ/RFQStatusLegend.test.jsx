import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import RFQStatusLegend from '../../../pages/dashboard/RFQ/components/RFQStatusLegend';

describe('RFQStatusLegend Component', () => {
  const counts = { all: 7, new: 2, quoting: 3, won: 1, lost: 1 };

  beforeEach(() => localStorage.removeItem('freel_rfq_legend_collapsed'));

  it('shows the total from the server counts', () => {
    render(<RFQStatusLegend counts={counts} activeTab="ALL" onSelectTab={vi.fn()} />);
    expect(screen.getByText('How an RFQ moves')).toBeInTheDocument();
    expect(screen.getByText('7 RFQs in total')).toBeInTheDocument();
  });

  it('shows one card per stage with its count', () => {
    render(<RFQStatusLegend counts={counts} activeTab="ALL" onSelectTab={vi.fn()} />);
    expect(screen.getByText('New request')).toBeInTheDocument();
    expect(screen.getByText('Quoting')).toBeInTheDocument();
    expect(screen.getByText('Won')).toBeInTheDocument();
    expect(screen.getByText('Lost')).toBeInTheDocument();
    expect(screen.getByText('3 RFQs')).toBeInTheDocument();
    expect(screen.getAllByText('1 RFQ')).toHaveLength(2);
  });

  it('selects the matching tab when a card is clicked', () => {
    const handleSelectTab = vi.fn();
    render(<RFQStatusLegend counts={counts} activeTab="ALL" onSelectTab={handleSelectTab} />);
    fireEvent.click(screen.getByText('Won').closest('.rfq-stage-item'));
    expect(handleSelectTab).toHaveBeenCalledWith('won');
  });

  it('collapses and expands', () => {
    render(<RFQStatusLegend counts={counts} activeTab="ALL" onSelectTab={vi.fn()} />);
    fireEvent.click(screen.getByText('Hide guide'));
    expect(screen.queryByText('New request')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Show guide'));
    expect(screen.getByText('New request')).toBeInTheDocument();
  });
});
