package migrations

import (
	"os"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration146_DebitNotes(t *testing.T) {
	bytes, err := os.ReadFile("146_debit_notes.sql")
	require.NoError(t, err, "Migration 146 SQL file must exist")
	sqlText := string(bytes)

	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS debit_notes")
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS debit_note_items")
	assert.Contains(t, sqlText, "org_id              BIGINT NOT NULL", "debit notes must belong to a company")
	assert.NotContains(t, sqlText, "TEXT NOT NULL DEFAULT ''", "MySQL 8 rejects literal defaults on TEXT")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS debit_notes")
}
