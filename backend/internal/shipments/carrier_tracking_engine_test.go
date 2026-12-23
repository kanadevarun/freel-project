package shipments

import (
	"testing"

	"github.com/freel/backend/internal/shipments/spec"
	"github.com/stretchr/testify/assert"
)

func TestMapCarrierMilestoneToShipmentStatus(t *testing.T) {
	tests := []struct {
		milestone string
		expected  string
	}{
		{"GATE_IN", spec.BOOKED},
		{"BOOKED", spec.BOOKED},
		{"LOADED", spec.DEPARTED},
		{"DEPARTED", spec.DEPARTED},
		{"IN_TRANSIT", spec.IN_TRANSIT},
		{"STOWED", spec.IN_TRANSIT},
		{"ARRIVED", spec.ARRIVED},
		{"DISCHARGED", spec.ARRIVED},
		{"DELIVERED", spec.DELIVERED},
		{"GATE_OUT", spec.DELIVERED},
		{"CUSTOMS_HOLD", spec.EXCEPTION},
		{"UNKNOWN_CODE", spec.IN_TRANSIT},
	}

	for _, tc := range tests {
		t.Run(tc.milestone, func(t *testing.T) {
			res := MapCarrierMilestoneToShipmentStatus(tc.milestone)
			assert.Equal(t, tc.expected, res)
		})
	}
}

func TestShouldAdvanceStatus(t *testing.T) {
	// Status Rank: BOOKING_PENDING (1) < BOOKED (2) < DEPARTED (3) < IN_TRANSIT (4) < ARRIVED (5) < DELIVERED (6)
	// Normal progression
	assert.True(t, ShouldAdvanceStatus(spec.BOOKING_PENDING, spec.BOOKED))
	assert.True(t, ShouldAdvanceStatus(spec.BOOKED, spec.DEPARTED))
	assert.True(t, ShouldAdvanceStatus(spec.DEPARTED, spec.IN_TRANSIT))
	assert.True(t, ShouldAdvanceStatus(spec.IN_TRANSIT, spec.ARRIVED))
	assert.True(t, ShouldAdvanceStatus(spec.ARRIVED, spec.DELIVERED))

	// Out-of-order or stale events must NEVER downgrade an advanced status
	assert.False(t, ShouldAdvanceStatus(spec.DELIVERED, spec.ARRIVED), "DELIVERED must not regress to ARRIVED")
	assert.False(t, ShouldAdvanceStatus(spec.DELIVERED, spec.DEPARTED), "DELIVERED must not regress to DEPARTED")
	assert.False(t, ShouldAdvanceStatus(spec.ARRIVED, spec.DEPARTED), "ARRIVED must not regress to DEPARTED")
	assert.False(t, ShouldAdvanceStatus(spec.IN_TRANSIT, spec.BOOKED), "IN_TRANSIT must not regress to BOOKED")
	assert.False(t, ShouldAdvanceStatus(spec.DEPARTED, spec.BOOKED), "DEPARTED must not regress to BOOKED")

	// Equal status must not advance
	assert.False(t, ShouldAdvanceStatus(spec.DEPARTED, spec.DEPARTED))
	assert.False(t, ShouldAdvanceStatus(spec.DELIVERED, spec.DELIVERED))
}
