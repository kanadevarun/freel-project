import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AirDetailsPanel from '../../../pages/dashboard/Shipments/AirDetailsPanel';
import { shipmentService } from '../../../services/shipmentService';

vi.mock('../../../services/shipmentService', () => ({
  shipmentService: { getAirDetails: vi.fn(), updateAirDetails: vi.fn() },
}));

const direct = { mawb: '176-12345675', hawb: '', legs: [{ flight_number: 'EK 511', origin_airport: 'DEL', destination_airport: 'DXB' }] };

describe('AirDetailsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    shipmentService.getAirDetails.mockResolvedValue(direct);
  });

  it('shows the route and waybills', async () => {
    render(<AirDetailsPanel shipmentId={508} origin="DEL" destination="DXB" />);
    expect(await screen.findByLabelText('Route DEL to DXB')).toHaveTextContent('DEL → DXB');
    expect(screen.getByText('176-12345675')).toBeInTheDocument();
    expect(screen.getByText('Times not set')).toBeInTheDocument();
  });

  it('adds a connecting flight that leaves from where the first lands, and saves', async () => {
    const onSaved = vi.fn();
    shipmentService.updateAirDetails.mockResolvedValue({ ...direct, legs: [] });
    render(<AirDetailsPanel shipmentId={508} origin="DEL" destination="DXB" onSaved={onSaved} />);
    fireEvent.click(await screen.findByRole('button', { name: /edit/i }));
    fireEvent.click(screen.getByRole('button', { name: /add connecting flight/i }));

    const to = screen.getAllByLabelText('To');
    fireEvent.change(to[0], { target: { value: 'mct' } });
    const from = screen.getAllByLabelText('From');
    expect(from[1].value).toBe('MCT');
    expect(to[1].value).toBe('DXB');

    fireEvent.change(screen.getAllByLabelText('Flight')[1], { target: { value: 'wy609' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() => expect(shipmentService.updateAirDetails).toHaveBeenCalledTimes(1));
    const [, body] = shipmentService.updateAirDetails.mock.calls[0];
    expect(body.legs.map((l) => `${l.flight_number} ${l.origin_airport}-${l.destination_airport}`)).toEqual(['EK 511 DEL-MCT', 'WY609 MCT-DXB']);
    expect(onSaved).toHaveBeenCalled();
  });

  it('blocks saving an air waybill with a wrong check digit', async () => {
    render(<AirDetailsPanel shipmentId={508} origin="DEL" destination="DXB" />);
    fireEvent.click(await screen.findByRole('button', { name: /edit/i }));
    fireEvent.change(screen.getByLabelText(/master air waybill/i), { target: { value: '176-12345676' } });
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
    expect(screen.getByText(/last digit checks out/i)).toBeInTheDocument();
  });

  it('shows the server reason when a save is refused', async () => {
    shipmentService.updateAirDetails.mockRejectedValue({ message: 'flight 2 leaves BAH, but flight 1 lands at DXB' });
    render(<AirDetailsPanel shipmentId={508} origin="DEL" destination="DXB" />);
    fireEvent.click(await screen.findByRole('button', { name: /edit/i }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('flight 2 leaves BAH');
  });
});
