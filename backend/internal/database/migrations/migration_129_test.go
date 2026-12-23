package migrations

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestMigration129_SyntaxAndCompatibility verifies migration 129 syntax for both MySQL 8 and MariaDB.
func TestMigration129_SyntaxAndCompatibility(t *testing.T) {
	data, err := FS.ReadFile("129_carrier_booking_request_reference.sql")
	require.NoError(t, err, "Migration 129 file must be embedded and readable")
	content := string(data)

	// Verify standard rubenv/sql-migrate tags exist
	assert.Contains(t, content, "-- +migrate Up", "Must contain Up migration marker")
	assert.Contains(t, content, "-- +migrate Down", "Must contain Down migration marker")

	// Split Up and Down parts
	parts := strings.Split(content, "-- +migrate Down")
	require.Len(t, parts, 2, "Must have exactly one Down split")
	upPart := parts[0]
	downPart := parts[1]

	// 1. Verify UP Migration DDL
	assert.Contains(t, upPart, "ALTER TABLE bookings", "Must alter bookings table")
	assert.Contains(t, upPart, "ADD COLUMN carrier_booking_request_reference VARCHAR(100) NULL AFTER carrier_booking_reference",
		"Must add carrier_booking_request_reference with exact type and placement")
	assert.Contains(t, upPart, "ADD COLUMN carrier_amendment_status VARCHAR(50) NULL AFTER carrier_booking_status",
		"Must add carrier_amendment_status with exact type and placement")

	// Verify standard MySQL 8.0 compatibility:
	// MySQL 8.0 does NOT support 'IF NOT EXISTS' in ALTER TABLE ADD COLUMN.
	// Ensuring standard universal ADD COLUMN syntax is used for cross-engine compatibility.
	assert.NotContains(t, upPart, "IF NOT EXISTS", "Must avoid IF NOT EXISTS to guarantee MySQL 8.0 GA compatibility")

	// 2. Verify DOWN Migration DDL (Rollback)
	assert.Contains(t, downPart, "ALTER TABLE bookings", "Down migration must alter bookings table")
	assert.Contains(t, downPart, "DROP COLUMN carrier_amendment_status", "Down migration must drop carrier_amendment_status")
	assert.Contains(t, downPart, "DROP COLUMN carrier_booking_request_reference", "Down migration must drop carrier_booking_request_reference")
	assert.NotContains(t, downPart, "IF EXISTS", "Must avoid IF EXISTS to guarantee MySQL 8.0 GA compatibility")

	// 3. Schema & Column Order Verification
	// Columns must be placed adjacent to their corresponding carrier fields:
	// - carrier_booking_request_reference right after carrier_booking_reference
	// - carrier_amendment_status right after carrier_booking_status
	reqRefIdx := strings.Index(upPart, "carrier_booking_request_reference")
	amendStatusIdx := strings.Index(upPart, "carrier_amendment_status")
	assert.True(t, reqRefIdx > 0 && amendStatusIdx > reqRefIdx, "Columns must be declared in logical operational sequence")
}
