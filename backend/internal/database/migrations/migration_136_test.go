package migrations_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration136_SyntaxAndCompatibility(t *testing.T) {
	migrationPath := filepath.Join(".", "136_carrier_commercial_schedules.sql")
	content, err := os.ReadFile(migrationPath)
	require.NoError(t, err, "Migration 136 file must be readable")

	sqlText := string(content)

	// 1. Verify standard Up / Down blocks
	assert.Contains(t, sqlText, "-- +migrate Up", "Migration must have an Up block")
	assert.Contains(t, sqlText, "-- +migrate Down", "Migration must have a Down block")

	// 2. Verify carrier_schedule_point_to_point_routes table
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_schedule_point_to_point_routes")
	assert.Contains(t, sqlText, "org_id BIGINT NOT NULL")
	assert.Contains(t, sqlText, "carrier_code VARCHAR(50) NOT NULL")
	assert.Contains(t, sqlText, "place_of_receipt VARCHAR(10) NOT NULL")
	assert.Contains(t, sqlText, "place_of_delivery VARCHAR(10) NOT NULL")
	assert.Contains(t, sqlText, "total_solutions INT NOT NULL DEFAULT 0")
	assert.Contains(t, sqlText, "solutions_payload JSON NOT NULL")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_sched_p2p_org_pair (org_id, carrier_code, place_of_receipt, place_of_delivery)")

	// 3. Verify carrier_schedule_port_schedules table
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_schedule_port_schedules")
	assert.Contains(t, sqlText, "un_location_code VARCHAR(10) NOT NULL")
	assert.Contains(t, sqlText, "schedule_date VARCHAR(20) NOT NULL")
	assert.Contains(t, sqlText, "schedules_payload JSON NOT NULL")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_sched_port_org_date (org_id, carrier_code, un_location_code, schedule_date)")

	// 4. Verify carrier_schedule_vessel_schedules table
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_schedule_vessel_schedules")
	assert.Contains(t, sqlText, "search_query_key VARCHAR(150) NOT NULL")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_sched_vessel_org_key (org_id, carrier_code, search_query_key)")

	// 5. Verify carrier_schedule_sync_metadata table
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_schedule_sync_metadata")
	assert.Contains(t, sqlText, "schedule_type VARCHAR(50) NOT NULL")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_sched_sync_meta (org_id, carrier_code, schedule_type)")

	// 6. Verify Down migration
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_schedule_sync_metadata;")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_schedule_vessel_schedules;")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_schedule_port_schedules;")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_schedule_point_to_point_routes;")

	// 7. Ensure non-destructive to existing tables
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE IF EXISTS CARRIER_INTEGRATIONS"))
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE IF EXISTS CARRIER_PROVIDERS"))
}

