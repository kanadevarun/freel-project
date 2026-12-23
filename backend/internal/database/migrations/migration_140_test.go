package migrations_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration140_SyntaxAndCompatibility(t *testing.T) {
	migrationPath := filepath.Join(".", "140_communications_outbound_operations.sql")
	content, err := os.ReadFile(migrationPath)
	require.NoError(t, err, "Migration 140 file must be readable")

	sqlText := string(content)

	// 1. Verify standard Up / Down blocks
	assert.Contains(t, sqlText, "-- +migrate Up", "Migration must have an Up block")
	assert.Contains(t, sqlText, "-- +migrate Down", "Migration must have a Down block")

	// 2. Verify comm_outbound_operations table
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS comm_outbound_operations", "Must create comm_outbound_operations table")
	assert.Contains(t, sqlText, "org_id BIGINT NOT NULL", "Must enforce tenant isolation org_id")
	assert.Contains(t, sqlText, "account_id BIGINT NOT NULL", "Must link to account_id")
	assert.Contains(t, sqlText, "user_id BIGINT NOT NULL", "Must track user_id who executed operation")
	assert.Contains(t, sqlText, "idempotency_key VARCHAR(128) NOT NULL", "Must track client-generated idempotency_key")
	assert.Contains(t, sqlText, "operation_type VARCHAR(50) NOT NULL", "Must track operation type")
	assert.Contains(t, sqlText, "status VARCHAR(50) NOT NULL DEFAULT 'PENDING'", "Must track status")
	assert.Contains(t, sqlText, "target_draft_id BIGINT NULL", "Must track target draft ID if applicable")
	assert.Contains(t, sqlText, "provider_draft_id VARCHAR(255) NULL", "Must track provider draft ID")
	assert.Contains(t, sqlText, "provider_message_id VARCHAR(255) NULL", "Must track provider message ID")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_comm_outbound_idempotency (org_id, account_id, idempotency_key)", "Must enforce unique idempotency per mailbox")
	assert.Contains(t, sqlText, "FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE", "Must cascade delete with account")

	// 3. Verify Down rollback migration
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS comm_outbound_operations;", "Down migration must drop comm_outbound_operations")
}

