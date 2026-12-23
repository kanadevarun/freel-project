package migrations

import (
	"os"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration149_OutreachActivitiesIsMySQL(t *testing.T) {
	bytes, err := os.ReadFile("149_outreach_activities_mysql.sql")
	require.NoError(t, err)
	up := ExtractUpSQL(string(bytes))

	assert.Contains(t, up, "CREATE TABLE IF NOT EXISTS outreach_activities")
	assert.Contains(t, up, "org_id        BIGINT NOT NULL", "activities must belong to a company")
	assert.Contains(t, up, "AUTO_INCREMENT")
	assert.NotContains(t, up, "BIGSERIAL", "PostgreSQL syntax is skipped on MySQL")
	assert.NotContains(t, up, "WITH TIME ZONE", "PostgreSQL syntax is skipped on MySQL")
	assert.NotContains(t, up, "INSERT INTO", "no sample activities")
}
