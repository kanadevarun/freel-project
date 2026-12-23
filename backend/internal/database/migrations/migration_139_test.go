package migrations_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration139_SyntaxAndCompatibility(t *testing.T) {
	migrationPath := filepath.Join(".", "139_communications_sync_telemetry.sql")
	content, err := os.ReadFile(migrationPath)
	require.NoError(t, err, "Migration 139 file must be readable")

	sqlText := string(content)

	// 1. Verify standard Up / Down blocks
	assert.Contains(t, sqlText, "-- +migrate Up", "Migration must have an Up block")
	assert.Contains(t, sqlText, "-- +migrate Down", "Migration must have a Down block")

	// 2. Verify comm_webhook_events table
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS comm_webhook_events", "Must create comm_webhook_events table")
	assert.Contains(t, sqlText, "org_id BIGINT NOT NULL", "Must enforce tenant isolation org_id")
	assert.Contains(t, sqlText, "account_id BIGINT NOT NULL", "Must link to account_id")
	assert.Contains(t, sqlText, "subscription_id VARCHAR(255) NOT NULL", "Must track Graph subscription_id")
	assert.Contains(t, sqlText, "event_id VARCHAR(255) NOT NULL", "Must track event_id for deduplication")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_comm_webhook_dedup (account_id, subscription_id, event_id)", "Must enforce uniqueness for deduplication")
	assert.Contains(t, sqlText, "FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE", "Must cascade delete with account")

	// 3. Verify sync telemetry columns on comm_accounts
	assert.Contains(t, sqlText, "ALTER TABLE comm_accounts ADD COLUMN last_sync_attempt_at DATETIME NULL", "Must add last_sync_attempt_at")
	assert.Contains(t, sqlText, "ALTER TABLE comm_accounts ADD COLUMN sync_retry_count INT NOT NULL DEFAULT 0", "Must add sync_retry_count")

	// 4. Verify Down rollback migration
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS comm_webhook_events;", "Down migration must drop comm_webhook_events")
	assert.Contains(t, sqlText, "ALTER TABLE comm_accounts DROP COLUMN sync_retry_count;", "Down migration must drop sync_retry_count")
	assert.Contains(t, sqlText, "ALTER TABLE comm_accounts DROP COLUMN last_sync_attempt_at;", "Down migration must drop last_sync_attempt_at")
}

