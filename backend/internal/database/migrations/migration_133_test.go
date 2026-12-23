package migrations_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration133_SyntaxAndCompatibility(t *testing.T) {
	migrationPath := filepath.Join(".", "133_carrier_msc_contract_rates.sql")
	content, err := os.ReadFile(migrationPath)
	require.NoError(t, err, "Migration 133 file must be readable")

	sqlText := string(content)

	// 1. Verify standard Up / Down blocks
	assert.Contains(t, sqlText, "-- +migrate Up", "Migration must have an Up block")
	assert.Contains(t, sqlText, "-- +migrate Down", "Migration must have a Down block")

	// 2. Verify Up migration syntax for carrier_msc_contract_rates
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_msc_contract_rates", "Up migration must create carrier_msc_contract_rates")
	assert.Contains(t, sqlText, "org_id BIGINT NOT NULL", "Must enforce tenant isolation org_id")
	assert.Contains(t, sqlText, "offer_reference VARCHAR(100) NOT NULL", "Must store offer_reference")
	assert.Contains(t, sqlText, "rate_holder_code VARCHAR(100) NOT NULL", "Must store rate_holder_code")
	assert.Contains(t, sqlText, "freight_amount DECIMAL(14,4) NOT NULL", "Must store freight_amount with high precision")
	assert.Contains(t, sqlText, "raw_response JSON NOT NULL", "Must store raw_response payload")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_msc_cr_org_offer_ver (org_id, offer_reference, version)", "Must enforce uniqueness per tenant and version")
	assert.Contains(t, sqlText, "INDEX idx_msc_cr_org_created (org_id, created_at)", "Must index org_id and created_at")
	assert.Contains(t, sqlText, "INDEX idx_msc_cr_org_offer (org_id, offer_reference)", "Must index offer_reference with org_id")

	// 3. Verify Up migration syntax for carrier_msc_contract_rate_charges
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_msc_contract_rate_charges", "Up migration must create carrier_msc_contract_rate_charges")
	assert.Contains(t, sqlText, "contract_rate_id BIGINT NOT NULL", "Must reference contract_rate_id")
	assert.Contains(t, sqlText, "charge_code VARCHAR(20) NOT NULL", "Must store charge_code")
	assert.Contains(t, sqlText, "FOREIGN KEY (contract_rate_id) REFERENCES carrier_msc_contract_rates(id) ON DELETE CASCADE", "Must define foreign key with cascade delete")

	// 4. Verify Down migration syntax
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_msc_contract_rate_charges;", "Down migration must drop charges table first")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_msc_contract_rates;", "Down migration must drop rates table cleanly")

	// 5. Ensure non-destructive to existing tables
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE IF EXISTS CARRIER_INTEGRATIONS"), "Must not drop existing carrier_integrations table")
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE IF EXISTS CARRIER_PROVIDERS"), "Must not drop existing carrier_providers table")
}

