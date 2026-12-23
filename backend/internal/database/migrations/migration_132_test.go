package migrations_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration132_SyntaxAndCompatibility(t *testing.T) {
	migrationPath := filepath.Join(".", "132_carrier_jit_timestamp_submissions.sql")
	content, err := os.ReadFile(migrationPath)
	require.NoError(t, err, "Migration 132 file must be readable")

	sqlText := string(content)

	// 1. Verify standard Up / Down blocks
	assert.Contains(t, sqlText, "-- +migrate Up", "Migration must have an Up block")
	assert.Contains(t, sqlText, "-- +migrate Down", "Migration must have a Down block")

	// 2. Verify Up migration syntax
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS carrier_jit_timestamp_submissions", "Up migration must create carrier_jit_timestamp_submissions")
	assert.Contains(t, sqlText, "org_id BIGINT NOT NULL", "Must enforce tenant isolation org_id")
	assert.Contains(t, sqlText, "idempotency_fingerprint VARCHAR(64) NOT NULL", "Must store SHA-256 idempotency fingerprint")
	assert.Contains(t, sqlText, "INDEX idx_jit_sub_org (org_id, created_at)", "Must index org_id and created_at")
	assert.Contains(t, sqlText, "INDEX idx_jit_sub_fingerprint (org_id, idempotency_fingerprint, created_at)", "Must index fingerprint with org_id")

	// 3. Verify Down migration syntax
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS carrier_jit_timestamp_submissions", "Down migration must drop table cleanly")

	// 4. Ensure non-destructive to existing tables
	assert.False(t, strings.Contains(strings.ToUpper(sqlText), "DROP TABLE IF EXISTS CARRIER_INTEGRATIONS"), "Must not drop existing carrier_integrations table")
}
