package migrations

import (
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Every lead_interactions column the leads code reads or writes must be added on MySQL.
func TestMigration148_LeadInteractionColumnsMatchCode(t *testing.T) {
	bytes, err := os.ReadFile("148_lead_interactions_columns.sql")
	require.NoError(t, err)
	sqlText := ExtractUpSQL(string(bytes))

	code, err := os.ReadFile("../../leads/interactions.go")
	require.NoError(t, err)
	used := map[string]bool{}
	for _, m := range regexp.MustCompile(`\bli\.([a-z_]+)`).FindAllStringSubmatch(string(code), -1) {
		used[m[1]] = true
	}
	// Columns that come from older migrations.
	existing := []string{"id", "org_id", "lead_id", "direction", "created_at", "updated_at", "mailbox_id", "status",
		"retry_count", "last_retry_at", "last_error", "ai_summary", "drafted_reply", "partial_rfq_context",
		"rfc_message_id", "in_reply_to", "references_header", "sender", "recipients", "cc_recipients"}
	for _, c := range existing {
		delete(used, c)
	}
	for col := range used {
		assert.Contains(t, sqlText, "ADD COLUMN "+col+" ", "column %s is read by the leads code but never added", col)
	}
	assert.NotContains(t, strings.ToUpper(sqlText), "IF NOT EXISTS", "MySQL 8 has no ADD COLUMN IF NOT EXISTS")
	assert.Contains(t, sqlText, "interaction_type VARCHAR(50) NOT NULL DEFAULT 'EMAIL'")
}
