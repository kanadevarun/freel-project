import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AirOffersPanel from '../../../pages/dashboard/RFQ/AirOffersPanel';
import api from '../../../services/api';
import { rfqService } from '../../../services/rfqService';

vi.mock('../../../services/api', () => ({ default: { get: vi.fn() } }));
vi.mock('../../../services/rfqService', () => ({ rfqService: { createQuote: vi.fn() } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const offers = {
  provider: 'AIR_OFFERS_SIMULATED', simulated: true, chargeable_weight_kg: 400,
  offers: [
    { airline: 'Etihad Cargo', airline_code: 'EY', flights: ['EY 261', 'EY 315'], via: 'AUH', departs: '2026-12-29T07:00:00Z', arrives: '2026-12-29T18:00:00Z', rate_per_kg: 2.5, currency: 'USD', total: 1000, valid_until: '2026-12-28T06:00:00Z' },
    { airline: 'Emirates SkyCargo', airline_code: 'EK', flights: ['EK 604'], departs: '2026-12-29T02:00:00Z', arrives: '2026-12-29T05:30:00Z', rate_per_kg: 3, currency: 'USD', total: 1200, valid_until: '2026-12-28T06:00:00Z' },
  ],
};
const rfq = { id: 9398, origin: 'DEL', destination: 'DXB' };

describe('AirOffersPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockResolvedValue(offers);
  });

  it('warns that simulated offers are made up and picks the cheapest with a 20% default price', async () => {
    render(<AirOffersPanel rfq={rfq} />);
    expect(await screen.findByRole('note')).toHaveTextContent(/made up/i);
    expect(screen.getAllByRole('radio')[0]).toBeChecked();
    expect(screen.getByLabelText(/your price to the customer/i)).toHaveValue(1200);
  });

  it('will not add a quote priced at or below the airline price', async () => {
    render(<AirOffersPanel rfq={rfq} />);
    const price = await screen.findByLabelText(/your price to the customer/i);
    fireEvent.change(price, { target: { value: '1000' } });
    expect(screen.getByRole('button', { name: /add as carrier quote/i })).toBeDisabled();
    expect(screen.getByText(/must be more than the airline price/i)).toBeInTheDocument();
  });

  it('adds the chosen offer as a carrier quote with its flights in the note', async () => {
    const onAdded = vi.fn();
    rfqService.createQuote.mockResolvedValue({ id: 1 });
    render(<AirOffersPanel rfq={rfq} onAdded={onAdded} />);
    fireEvent.click((await screen.findAllByRole('radio'))[1]);
    fireEvent.click(screen.getByRole('button', { name: /add as carrier quote/i }));
    await waitFor(() => expect(rfqService.createQuote).toHaveBeenCalledTimes(1));
    const [id, body] = rfqService.createQuote.mock.calls[0];
    expect(id).toBe(9398);
    expect(body).toMatchObject({ carrier_name: 'Emirates SkyCargo', buy_price: 1200, sell_price: 1440, transit_time_days: 1, currency: 'USD' });
    expect(body.notes).toMatch(/^EK 604 direct/);
    expect(body.notes).toMatch(/Simulated offer/);
    expect(onAdded).toHaveBeenCalled();
  });

  it('shows the reason when no marketplace is connected', async () => {
    api.get.mockRejectedValue({ message: 'airline offers are not connected yet: add your own airline rate as a manual quote' });
    render(<AirOffersPanel rfq={rfq} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/not connected yet/);
  });
});
