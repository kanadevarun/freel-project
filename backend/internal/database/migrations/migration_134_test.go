package migrations_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration134_SyntaxAndCompatibility(t *testing.T) {
	migrationPath := filepath.Join(".", "134_carrier_referential_tables.sql")
	content, err := os.ReadFile(migrationPath)
	require.NoError(t, err, "Migration 134 file must be readable")

	sqlText := string(content)

	// 1. Verify standard Up / Down blocks
	assert.Contains(t, sqlText, "-- +migrate Up", "Migration must have an Up block")
	assert.Contains(t, sqlText, "-- +migrate Down", "Migration must have a Down block")

	// 2. Verify carrier_referential_equipment_activities
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_referential_equipment_activities")
	assert.Contains(t, sqlText, "carrier_code VARCHAR(50) NOT NULL")
	assert.Contains(t, sqlText, "activity_code VARCHAR(50) NOT NULL")
	assert.Contains(t, sqlText, "description VARCHAR(255) NOT NULL")
	assert.Contains(t, sqlText, "raw_payload JSON NOT NULL")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_ref_activity_code (carrier_code, activity_code)")

	// 3. Verify carrier_referential_vessels
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_referential_vessels")
	assert.Contains(t, sqlText, "vessel_imo_number VARCHAR(20) NOT NULL")
	assert.Contains(t, sqlText, "vessel_name VARCHAR(150) NOT NULL")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_ref_vessel_imo (carrier_code, vessel_imo_number)")

	// 4. Verify carrier_referential_unlocodes
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_referential_unlocodes")
	assert.Contains(t, sqlText, "un_location_code VARCHAR(10) NOT NULL")
	assert.Contains(t, sqlText, "country_code VARCHAR(5) NOT NULL")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_ref_unlocode (carrier_code, un_location_code)")

	// 5. Verify carrier_referential_hs_codes
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_referential_hs_codes")
	assert.Contains(t, sqlText, "hs_code VARCHAR(10) NOT NULL")
	assert.Contains(t, sqlText, "code_description VARCHAR(500) NOT NULL")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_ref_hscode (carrier_code, hs_code)")

	// 6. Verify carrier_referential_sync_metadata
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_referential_sync_metadata")
	assert.Contains(t, sqlText, "dataset_type VARCHAR(50) NOT NULL")
	assert.Contains(t, sqlText, "status VARCHAR(50) NOT NULL")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_ref_sync_dataset (carrier_code, dataset_type)")

	// 7. Verify Down migration
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_referential_sync_metadata;")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_referential_hs_codes;")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_referential_unlocodes;")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_referential_vessels;")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_referential_equipment_activities;")

	// 8. Ensure non-destructive to existing tables
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE IF EXISTS CARRIER_INTEGRATIONS"))
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE IF EXISTS CARRIER_PROVIDERS"))
}

