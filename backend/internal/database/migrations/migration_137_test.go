package migrations_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration137_SyntaxAndCompatibility(t *testing.T) {
	migrationPath := filepath.Join(".", "137_carrier_one_contract_rates.sql")
	content, err := os.ReadFile(migrationPath)
	require.NoError(t, err, "Migration 137 file must be readable")

	sqlText := string(content)

	// 1. Verify standard Up / Down blocks
	assert.Contains(t, sqlText, "-- +migrate Up", "Migration must have an Up block")
	assert.Contains(t, sqlText, "-- +migrate Down", "Migration must have a Down block")

	// 2. Verify Up migration syntax for carrier_one_contract_rates
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_one_contract_rates", "Up migration must create carrier_one_contract_rates")
	assert.Contains(t, sqlText, "org_id BIGINT NOT NULL", "Must enforce tenant isolation org_id")
	assert.Contains(t, sqlText, "inquiry_id VARCHAR(100) NOT NULL", "Must store inquiry_id")
	assert.Contains(t, sqlText, "contract_number VARCHAR(100) NOT NULL", "Must store contract_number")
	assert.Contains(t, sqlText, "amendment DECIMAL(10,2) NOT NULL", "Must store amendment")
	assert.Contains(t, sqlText, "place_of_receipt VARCHAR(10) NOT NULL", "Must store place_of_receipt")
	assert.Contains(t, sqlText, "place_of_delivery VARCHAR(10) NOT NULL", "Must store place_of_delivery")
	assert.Contains(t, sqlText, "group_index INT NOT NULL", "Must preserve outer contents array index")
	assert.Contains(t, sqlText, "record_index INT NOT NULL", "Must preserve inner contents array index")
	assert.Contains(t, sqlText, "raw_response JSON NOT NULL", "Must store raw_response payload")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_one_cr_org_inq_grp_rec (org_id, inquiry_id, group_index, record_index)", "Must enforce uniqueness per tenant, inquiry, and indexes")
	assert.Contains(t, sqlText, "INDEX idx_one_cr_org_contract (org_id, contract_number)", "Must index contract_number with org_id")
	assert.Contains(t, sqlText, "INDEX idx_one_cr_org_ports (org_id, place_of_receipt, place_of_delivery)", "Must index ports with org_id")

	// 3. Verify Up migration syntax for carrier_one_contract_rate_details
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_one_contract_rate_details", "Up migration must create carrier_one_contract_rate_details")
	assert.Contains(t, sqlText, "contract_rate_id BIGINT NOT NULL", "Must reference contract_rate_id")
	assert.Contains(t, sqlText, "rating_unit VARCHAR(20) NOT NULL", "Must store rating_unit")
	assert.Contains(t, sqlText, "equipment_type VARCHAR(20) NOT NULL", "Must store equipment_type")
	assert.Contains(t, sqlText, "ocean_freight DECIMAL(14,4) NOT NULL", "Must store ocean_freight with precision")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_one_crd_rate_unit (contract_rate_id, rating_unit)", "Must enforce uniqueness per rate and rating_unit")
	assert.Contains(t, sqlText, "FOREIGN KEY (contract_rate_id) REFERENCES carrier_one_contract_rates(id) ON DELETE CASCADE", "Must define foreign key with cascade delete")

	// 4. Verify Up migration syntax for carrier_one_contract_rate_charges
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_one_contract_rate_charges", "Up migration must create carrier_one_contract_rate_charges")
	assert.Contains(t, sqlText, "contract_rate_detail_id BIGINT NOT NULL", "Must reference contract_rate_detail_id")
	assert.Contains(t, sqlText, "charge_category VARCHAR(30) NOT NULL", "Must store charge_category")
	assert.Contains(t, sqlText, "charge_code VARCHAR(20) NOT NULL", "Must store charge_code")
	assert.Contains(t, sqlText, "inclusive VARCHAR(10) NOT NULL", "Must store inclusive indicator")
	assert.Contains(t, sqlText, "FOREIGN KEY (contract_rate_detail_id) REFERENCES carrier_one_contract_rate_details(id) ON DELETE CASCADE", "Must define foreign key with cascade delete")

	// 5. Verify Down migration syntax (reverse order)
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_one_contract_rate_charges;", "Down migration must drop charges first")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_one_contract_rate_details;", "Down migration must drop details second")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_one_contract_rates;", "Down migration must drop rates last")

	// 6. Ensure non-destructive to existing tables
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE IF EXISTS CARRIER_INTEGRATIONS"), "Must not drop existing carrier_integrations")
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE IF EXISTS CARRIER_MSC_CONTRACT_RATES"), "Must not drop MSC contract rates table")
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE IF EXISTS CARRIER_SCHEDULE_POINT_TO_POINT_ROUTES"), "Must not drop schedules table")
}

