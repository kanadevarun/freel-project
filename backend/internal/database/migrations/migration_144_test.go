package migrations

import (
	"os"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration144_CommunicationsShipmentChanges(t *testing.T) {
	bytes, err := os.ReadFile("144_communications_shipment_changes.sql")
	require.NoError(t, err, "Migration 144 SQL file must exist")

	sqlText := string(bytes)

	// Check table creation
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS comm_shipment_changes", "Migration 144 must create comm_shipment_changes table")
	assert.Contains(t, sqlText, "field_name VARCHAR(64) NOT NULL", "Must contain field_name column")
	assert.Contains(t, sqlText, "previous_value TEXT NULL", "Must contain previous_value column")
	assert.Contains(t, sqlText, "new_value TEXT NOT NULL", "Must contain new_value column")
	assert.Contains(t, sqlText, "confidence FLOAT NOT NULL DEFAULT 0.0", "Must contain confidence column")
	assert.Contains(t, sqlText, "source_snippet TEXT NULL", "Must contain source_snippet column")
	assert.Contains(t, sqlText, "status VARCHAR(32) NOT NULL DEFAULT 'PENDING_APPROVAL'", "Must contain status column with PENDING_APPROVAL default")
	assert.Contains(t, sqlText, "reviewed_by_user_id BIGINT NULL", "Must contain reviewed_by_user_id column")
	assert.Contains(t, sqlText, "reviewed_at DATETIME NULL", "Must contain reviewed_at column")
	assert.Contains(t, sqlText, "applied_at DATETIME NULL", "Must contain applied_at column")

	// Check indexes
	assert.Contains(t, sqlText, "idx_comm_changes_rfq_status", "Must contain rfq and status index")
	assert.Contains(t, sqlText, "idx_comm_changes_thread", "Must contain thread index")

	// Check rollback
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS comm_shipment_changes", "Down migration must drop comm_shipment_changes")
}
