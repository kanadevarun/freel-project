import { describe, it, expect } from 'vitest';
import { airlineUpdate } from '../../../pages/dashboard/Communications/emailFlow';

describe('airlineUpdate', () => {
  it('reads an airline booking confirmation', () => {
    const u = airlineUpdate('Booking confirmed: AWB 176-12345690 BOM-DXB EK 501',
      'AWB 176-12345690, flight EK 501 on 2 January, Mumbai (BOM) to Dubai (DXB).');
    expect(u).toMatchObject({ awb: '176-12345690', event: 'Booking confirmed', flights: ['EK 501'], route: 'BOM → DXB' });
  });
  it('reads an offload with the new flight', () => {
    const u = airlineUpdate('Offload notice: AWB 020-12345686 moved to next flight', 'AWB 020-12345686 was offloaded from LH 761. It is rebooked on LH 763.');
    expect(u).toMatchObject({ event: 'Offloaded', flights: ['LH 761', 'LH 763'] });
  });
  it('ignores a customer quote request and an email without an AWB', () => {
    expect(airlineUpdate('Air freight quote: 2 pallets Mumbai to Dubai', 'Please send your best offer and the AWB once booked.')).toBeNull();
    expect(airlineUpdate('Customs hold: HAWB LHQ-2611', 'Shipment is on hold at Dubai customs.')).toBeNull();
  });
});
