package migrations_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration135_SyntaxAndCompatibility(t *testing.T) {
	migrationPath := filepath.Join(".", "135_carrier_consumption_snapshots.sql")
	content, err := os.ReadFile(migrationPath)
	require.NoError(t, err, "Migration 135 file must be readable")

	sqlText := string(content)

	// 1. Verify standard Up / Down blocks
	assert.Contains(t, sqlText, "-- +migrate Up", "Migration must have an Up block")
	assert.Contains(t, sqlText, "-- +migrate Down", "Migration must have a Down block")

	// 2. Verify carrier_consumption_snapshots table
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_consumption_snapshots")
	assert.Contains(t, sqlText, "org_id BIGINT NOT NULL")
	assert.Contains(t, sqlText, "carrier_code VARCHAR(50) NOT NULL")
	assert.Contains(t, sqlText, "reporting_source VARCHAR(50) NOT NULL")
	assert.Contains(t, sqlText, "period VARCHAR(50) NOT NULL")
	assert.Contains(t, sqlText, "total_requests BIGINT NOT NULL DEFAULT 0")
	assert.Contains(t, sqlText, "success_percentage DECIMAL(5,2) NOT NULL DEFAULT 0.00")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_cons_snapshot (org_id, carrier_code, reporting_source, period, start_date, end_date)")

	// 3. Verify carrier_consumption_endpoint_metrics table
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_consumption_endpoint_metrics")
	assert.Contains(t, sqlText, "snapshot_id BIGINT NOT NULL")
	assert.Contains(t, sqlText, "api_name VARCHAR(100) NOT NULL")
	assert.Contains(t, sqlText, "FOREIGN KEY (snapshot_id) REFERENCES carrier_consumption_snapshots(id) ON DELETE CASCADE")

	// 4. Verify carrier_consumption_sync_metadata table
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_consumption_sync_metadata")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_cons_sync_meta (org_id, carrier_code, reporting_source)")

	// 5. Verify Down migration
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_consumption_sync_metadata;")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_consumption_endpoint_metrics;")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_consumption_snapshots;")

	// 6. Ensure non-destructive to existing tables
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE IF EXISTS CARRIER_INTEGRATIONS"))
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE IF EXISTS CARRIER_PROVIDERS"))
}

