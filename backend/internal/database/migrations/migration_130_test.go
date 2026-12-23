package migrations

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestMigration130_SyntaxAndCompatibility verifies migration 130 syntax for MySQL 8 and MariaDB.
func TestMigration130_SyntaxAndCompatibility(t *testing.T) {
	data, err := FS.ReadFile("130_carrier_cancellation_status.sql")
	require.NoError(t, err, "Migration 130 file must be embedded and readable")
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
	assert.Contains(t, upPart, "ADD COLUMN carrier_cancellation_status VARCHAR(50) NULL AFTER carrier_amendment_status",
		"Must add carrier_cancellation_status with exact type and placement")

	// Verify MySQL 8.0 GA compatibility
	assert.NotContains(t, upPart, "IF NOT EXISTS", "Must avoid IF NOT EXISTS to guarantee MySQL 8.0 GA compatibility")

	// 2. Verify DOWN Migration DDL (Rollback)
	assert.Contains(t, downPart, "ALTER TABLE bookings", "Down migration must alter bookings table")
	assert.Contains(t, downPart, "DROP COLUMN carrier_cancellation_status", "Down migration must drop carrier_cancellation_status")
	assert.NotContains(t, downPart, "IF EXISTS", "Must avoid IF EXISTS to guarantee MySQL 8.0 GA compatibility")
}
