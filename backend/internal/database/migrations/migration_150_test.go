package migrations

import (
	"os"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Every outreach_sequences column the outreach code writes must exist on MySQL.
func TestMigration150_OutreachSequenceColumns(t *testing.T) {
	bytes, err := os.ReadFile("150_outreach_sequence_text.sql")
	require.NoError(t, err)
	sqlText := ExtractUpSQL(string(bytes))
	code, err := os.ReadFile("../../outreach/dl.go")
	require.NoError(t, err)
	require.Contains(t, string(code), "INSERT INTO outreach_sequences (campaign_id, step_number, channel, name, subject, body, template")
	for _, col := range []string{"name", "subject", "body"} {
		assert.Contains(t, sqlText, "ADD COLUMN "+col+" ", "column %s is written by the outreach code but never added", col)
	}
	assert.NotContains(t, strings.ToUpper(sqlText), "IF NOT EXISTS")
}
