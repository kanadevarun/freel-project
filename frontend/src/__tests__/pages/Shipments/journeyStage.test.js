import { describe, it, expect } from 'vitest';
import { journeyStageLabel } from '../../../pages/dashboard/Shipments/journeyStage';

describe('journeyStageLabel', () => {
  it('names the stage reached instead of always "In Transit"', () => {
    expect(journeyStageLabel('BOOKED')).toBe('Booked, not yet departed');
    expect(journeyStageLabel('DEPARTED')).toBe('In transit');
    expect(journeyStageLabel('in_transit')).toBe('In transit');
    expect(journeyStageLabel('ARRIVED')).toBe('Arrived at destination');
    expect(journeyStageLabel(undefined)).toBe('Not started');
  });
});
