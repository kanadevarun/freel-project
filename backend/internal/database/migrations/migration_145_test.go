package migrations

import (
	"os"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration145_CommunicationsPerformanceIndexes(t *testing.T) {
	bytes, err := os.ReadFile("145_communications_performance_indexes.sql")
	require.NoError(t, err, "Migration 145 SQL file must exist")

	sqlText := string(bytes)

	// Check index creations
	assert.Contains(t, sqlText, "idx_comm_threads_org_account_lastmsg", "Must create composite index on threads")
	assert.Contains(t, sqlText, "idx_comm_messages_folder_thread", "Must create folder_thread index on messages")
	assert.Contains(t, sqlText, "idx_comm_messages_org_thread_rcvd", "Must create org_thread_rcvd index on messages")
	assert.Contains(t, sqlText, "idx_comm_attachments_org_msg", "Must create org_msg index on attachments")
	assert.Contains(t, sqlText, "idx_comm_ai_insights_org_created", "Must create org_created index on ai_insights")
	assert.Contains(t, sqlText, "idx_comm_outbound_org_status", "Must create org_status index on outbound_operations")

	// Check rollback statements
	assert.Contains(t, sqlText, "DROP INDEX idx_comm_threads_org_account_lastmsg ON comm_threads", "Down migration must drop threads composite index")
	assert.Contains(t, sqlText, "DROP INDEX idx_comm_messages_folder_thread ON comm_messages", "Down migration must drop messages folder_thread index")
}

