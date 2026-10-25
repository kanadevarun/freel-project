import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import InteractiveTrackingMap from '../../components/TrackingMap/InteractiveTrackingMap';

describe('InteractiveTrackingMap Component', () => {
  it('renders correctly with object origin and destination without throwing React error #31', () => {
    const mockRoute = {
      origin: { name: 'Nhava Sheva (INNSA)', lat: 18.95, lng: 72.95 },
      destination: { name: 'Rotterdam (NLRTM)', lat: 51.92, lng: 4.47 },
      waypoints: [
        { name: 'Arabian Sea Transit', lat: 15.20, lng: 58.40 },
        { name: 'Gulf of Aden', lat: 12.50, lng: 45.00 },
      ],
    };

    const mockOrigin = { code: 'INNSA', name: 'Nhava Sheva', city: 'Mumbai', country: 'India', lat: 18.9499, lng: 72.9515 };
    const mockDest = { code: 'NLRTM', name: 'Rotterdam', city: 'Rotterdam', country: 'Netherlands', lat: 51.9244, lng: 4.4777 };

    expect(() => {
      render(
        <InteractiveTrackingMap
          origin={mockOrigin}
          destination={mockDest}
          route={mockRoute}
          currentPosition={{ latitude: 15.2, longitude: 58.4 }}
        />
      );
    }).not.toThrow();

    expect(screen.getByText(/Origin/i)).toBeInTheDocument();
    expect(screen.getByText(/Destination/i)).toBeInTheDocument();
  });

  it('renders correctly with string origin and destination codes', () => {
    const mockRoute = {
      origin: 'INNSA',
      destination: 'NLRTM',
      waypoints: [
        { name: 'Corridor 1', latitude: 18.95, longitude: 72.95 },
        { name: 'Corridor 2', latitude: 51.92, longitude: 4.47 },
      ],
    };

    render(
      <InteractiveTrackingMap
        origin="INNSA"
        destination="NLRTM"
        route={mockRoute}
        currentPosition={{ latitude: 18.0, longitude: 60.0 }}
      />
    );

    expect(screen.getByText(/INNSA/i)).toBeInTheDocument();
    expect(screen.getByText(/NLRTM/i)).toBeInTheDocument();
  });
});
