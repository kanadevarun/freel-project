package domain_test

import (
	"testing"
	"time"

	"github.com/freel/backend/internal/carrier/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestParseDCSATime(t *testing.T) {
	tests := []struct {
		name        string
		input       string
		expectZero  bool
		expectedUTC time.Time
	}{
		{
			name:        "RFC3339 UTC with Z",
			input:       "2024-08-20T04:00:00Z",
			expectedUTC: time.Date(2024, 8, 20, 4, 0, 0, 0, time.UTC),
		},
		{
			name:        "RFC3339Nano with fractional seconds",
			input:       "2024-08-20T04:00:00.500Z",
			expectedUTC: time.Date(2024, 8, 20, 4, 0, 0, 500000000, time.UTC),
		},
		{
			name:        "RFC3339 with positive timezone offset (+05:30 IST)",
			input:       "2024-08-20T09:30:00+05:30",
			expectedUTC: time.Date(2024, 8, 20, 4, 0, 0, 0, time.UTC),
		},
		{
			name:        "RFC3339 with negative timezone offset (-04:00 EDT)",
			input:       "2024-08-20T00:00:00-04:00",
			expectedUTC: time.Date(2024, 8, 20, 4, 0, 0, 0, time.UTC),
		},
		{
			name:        "ONE DCSA minute-precision with space (e.g. 2024-08-20 04:00)",
			input:       "2024-08-20 04:00",
			expectedUTC: time.Date(2024, 8, 20, 4, 0, 0, 0, time.UTC),
		},
		{
			name:        "DCSA minute-precision with T separator",
			input:       "2024-08-20T04:00",
			expectedUTC: time.Date(2024, 8, 20, 4, 0, 0, 0, time.UTC),
		},
		{
			name:        "DCSA minute-precision with UTC Z",
			input:       "2024-08-20T04:00Z",
			expectedUTC: time.Date(2024, 8, 20, 4, 0, 0, 0, time.UTC),
		},
		{
			name:        "Standard ISO date-time without offset",
			input:       "2024-08-20T04:00:00",
			expectedUTC: time.Date(2024, 8, 20, 4, 0, 0, 0, time.UTC),
		},
		{
			name:        "Date-time with space and without offset",
			input:       "2024-08-20 04:00:00",
			expectedUTC: time.Date(2024, 8, 20, 4, 0, 0, 0, time.UTC),
		},
		{
			name:        "Date-only timestamp (midnight UTC)",
			input:       "2024-08-20",
			expectedUTC: time.Date(2024, 8, 20, 0, 0, 0, 0, time.UTC),
		},
		{
			name:       "Empty string returns zero time",
			input:      "",
			expectZero: true,
		},
		{
			name:       "Whitespace string returns zero time",
			input:      "   ",
			expectZero: true,
		},
		{
			name:       "Invalid non-date string returns zero time safely",
			input:      "not-a-valid-date",
			expectZero: true,
		},
		{
			name:       "Out-of-range date values return zero time safely",
			input:      "2024-99-99 99:99",
			expectZero: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			res := domain.ParseDCSATime(tc.input)
			if tc.expectZero {
				assert.True(t, res.IsZero(), "Expected zero time for %q", tc.input)
			} else {
				assert.False(t, res.IsZero(), "Expected non-zero time for %q", tc.input)
				assert.True(t, res.Equal(tc.expectedUTC), "Parsed time %v should equal expected UTC %v", res.UTC(), tc.expectedUTC)
			}
		})
	}
}

func TestDecodeDCSAEvents(t *testing.T) {
	t.Run("Top-level array of events (ONE / MSC example format)", func(t *testing.T) {
		payload := `[
			{
				"eventID": "evt-one-001",
				"eventType": "EQUIPMENT",
				"eventDateTime": "2024-08-20 04:00",
				"eventClassifierCode": "ACT",
				"equipmentEventTypeCode": "LOAD",
				"equipmentReference": "ONEY1234567",
				"carrierBookingReference": "BKG-ONE-9988"
			},
			{
				"eventID": "evt-one-002",
				"eventType": "TRANSPORT",
				"eventDateTime": "2024-08-21 10:30",
				"eventClassifierCode": "ACT",
				"transportEventTypeCode": "DEPA",
				"carrierBookingReference": "BKG-ONE-9988"
			}
		]`

		events, err := domain.DecodeDCSAEvents([]byte(payload))
		require.NoError(t, err)
		require.Len(t, events, 2)

		assert.Equal(t, "evt-one-001", events[0].GetEventID())
		assert.Equal(t, "EQUIPMENT", events[0].EventType)
		assert.Equal(t, "ONEY1234567", events[0].EquipmentReference)
		assert.Equal(t, "BKG-ONE-9988", events[0].CarrierBookingRef)
		assert.Equal(t, "2024-08-20 04:00", events[0].EventDateTime)

		assert.Equal(t, "evt-one-002", events[1].GetEventID())
		assert.Equal(t, "TRANSPORT", events[1].EventType)
		assert.Equal(t, "DEPA", events[1].TransportEventTypeCode)
	})

	t.Run("Wrapped events object (DCSA schema format)", func(t *testing.T) {
		payload := `{
			"events": [
				{
					"eventId": "evt-wrapped-001",
					"eventType": "EQUIPMENT",
					"equipmentReference": "MSKU9988776"
				}
			]
		}`

		events, err := domain.DecodeDCSAEvents([]byte(payload))
		require.NoError(t, err)
		require.Len(t, events, 1)
		assert.Equal(t, "evt-wrapped-001", events[0].GetEventID())
		assert.Equal(t, "MSKU9988776", events[0].EquipmentReference)
	})

	t.Run("Empty array returns empty slice without error", func(t *testing.T) {
		events, err := domain.DecodeDCSAEvents([]byte("[]"))
		require.NoError(t, err)
		assert.Empty(t, events)
	})

	t.Run("Empty string returns error", func(t *testing.T) {
		events, err := domain.DecodeDCSAEvents([]byte(""))
		require.Error(t, err)
		assert.Nil(t, events)
		assert.Contains(t, err.Error(), "empty response received")
	})

	t.Run("Invalid JSON returns error", func(t *testing.T) {
		events, err := domain.DecodeDCSAEvents([]byte(`{"events": [invalid]}`))
		require.Error(t, err)
		assert.Nil(t, events)
	})

	t.Run("Carrier error object formatted cleanly", func(t *testing.T) {
		payload := `{
			"statusCode": 404,
			"statusCodeText": "Not Found",
			"errors": [
				{"reason": "NOT_FOUND", "message": "Booking reference not found"}
			]
		}`

		events, err := domain.DecodeDCSAEvents([]byte(payload))
		require.Error(t, err)
		assert.Nil(t, events)
		assert.Contains(t, err.Error(), "Booking reference not found")
	})
}

func TestNormalizeDCSAMilestone(t *testing.T) {
	assert.Equal(t, "GATE_IN", domain.NormalizeDCSAMilestone("EQUIPMENT", domain.DCSAMilestoneGateIn))
	assert.Equal(t, "GATE_OUT", domain.NormalizeDCSAMilestone("EQUIPMENT", domain.DCSAMilestoneGateOut))
	assert.Equal(t, "LOADED", domain.NormalizeDCSAMilestone("EQUIPMENT", domain.DCSAMilestoneLoaded))
	assert.Equal(t, "DISCHARGED", domain.NormalizeDCSAMilestone("EQUIPMENT", domain.DCSAMilestoneDischarge))
	assert.Equal(t, "DEPARTED", domain.NormalizeDCSAMilestone("TRANSPORT", domain.DCSAMilestoneDeparture))
	assert.Equal(t, "ARRIVED", domain.NormalizeDCSAMilestone("TRANSPORT", domain.DCSAMilestoneArrival))
	assert.Equal(t, "CUSTOMS_CLEARED", domain.NormalizeDCSAMilestone("SHIPMENT", domain.DCSAMilestoneCustoms))
	assert.Equal(t, "CUSTOMS_HOLD", domain.NormalizeDCSAMilestone("SHIPMENT", domain.DCSAMilestoneInspect))
	assert.Equal(t, "CUSTOM_CODE", domain.NormalizeDCSAMilestone("EQUIPMENT", "CUSTOM_CODE"))
	assert.Equal(t, "IN_TRANSIT", domain.NormalizeDCSAMilestone("", ""))
}

