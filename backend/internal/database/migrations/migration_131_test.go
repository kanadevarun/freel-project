package migrations_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration131_SyntaxAndCompatibility(t *testing.T) {
	migrationPath := filepath.Join(".", "131_carrier_webhook_events_booking_id.sql")
	content, err := os.ReadFile(migrationPath)
	require.NoError(t, err, "Migration 131 file must be readable")

	sqlText := string(content)

	// 1. Verify standard Up / Down blocks
	assert.Contains(t, sqlText, "-- +migrate Up", "Migration must have an Up block")
	assert.Contains(t, sqlText, "-- +migrate Down", "Migration must have a Down block")

	// 2. Verify Up migration syntax
	assert.Contains(t, sqlText, "ALTER TABLE carrier_webhook_events", "Up migration must alter carrier_webhook_events table")
	assert.Contains(t, sqlText, "ADD COLUMN booking_id BIGINT NULL", "Up migration must add booking_id as BIGINT NULL")
	assert.Contains(t, sqlText, "ADD INDEX idx_cwe_booking (org_id, booking_id)", "Up migration must index (org_id, booking_id)")

	// 3. Verify Down migration syntax
	assert.Contains(t, sqlText, "DROP COLUMN booking_id", "Down migration must drop booking_id column")
	assert.Contains(t, sqlText, "DROP INDEX idx_cwe_booking", "Down migration must drop idx_cwe_booking index")

	// 4. Ensure non-destructive
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE"), "Migration must NOT drop any tables")
}
