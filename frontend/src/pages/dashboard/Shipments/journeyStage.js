// The journey badge names the stage the shipment has reached; it used to say
// "In Transit" for every shipment, including ones only booked.
export const journeyStageLabel = (stage) => {
  switch (String(stage || '').toUpperCase()) {
    case 'BOOKING_PENDING': return 'Booking pending';
    case 'BOOKED': return 'Booked, not yet departed';
    case 'DEPARTED':
    case 'IN_TRANSIT': return 'In transit';
    case 'ARRIVED': return 'Arrived at destination';
    default: return 'Not started';
  }
};
