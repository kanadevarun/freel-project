package shipments

import (
	"testing"

	"github.com/freel/backend/internal/shipments/spec"
)

func TestTrackingProviderForAirUsesStoredEventsOnly(t *testing.T) {
	t.Setenv("APP_ENV", "development") // where the ocean simulator would otherwise be used
	if _, ok := trackingProviderFor(&spec.Shipment{TransportMode: "AIR"}).(*DatabaseTrackingProvider); !ok {
		t.Fatal("air shipment must use stored events, not the simulator")
	}
	if _, ok := trackingProviderFor(&spec.Shipment{TransportMode: "SEA"}).(*DatabaseTrackingProvider); ok {
		t.Fatal("sea shipment in development should keep the configured provider")
	}
}
