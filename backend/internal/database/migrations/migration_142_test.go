package migrations

import (
	"os"
	"strings"
	"testing"
)

func TestMigration142_SyntaxAndCompatibility(t *testing.T) {
	content, err := os.ReadFile("142_communications_ai_insights.sql")
	if err != nil {
		t.Fatalf("Failed to read migration 142 file: %v", err)
	}

	sqlText := string(content)

	// Check table creation
	if !strings.Contains(sqlText, "CREATE TABLE IF NOT EXISTS comm_ai_insights") {
		t.Errorf("Migration 142 must create comm_ai_insights table")
	}

	// Verify required columns
	requiredColumns := []string{
		"org_id BIGINT NOT NULL",
		"account_id BIGINT NOT NULL",
		"thread_id BIGINT NOT NULL",
		"message_id BIGINT NOT NULL",
		"is_logistics_related BOOLEAN NOT NULL DEFAULT FALSE",
		"intent VARCHAR(64) NOT NULL DEFAULT 'GENERAL_INQUIRY'",
		"confidence FLOAT NOT NULL DEFAULT 0.0",
		"sentiment VARCHAR(32) NOT NULL DEFAULT 'NEUTRAL'",
		"extracted_entities_json JSON NULL",
		"missing_fields_json JSON NULL",
		"ambiguous_fields_json JSON NULL",
		"source_evidence_json JSON NULL",
		"suggested_clarification_draft TEXT NULL",
		"processing_status VARCHAR(32) NOT NULL DEFAULT 'PENDING'",
		"review_status VARCHAR(32) NOT NULL DEFAULT 'PENDING_REVIEW'",
	}

	for _, col := range requiredColumns {
		if !strings.Contains(sqlText, col) {
			t.Errorf("Migration 142 missing required column definition: %s", col)
		}
	}

	// Verify constraints
	if !strings.Contains(sqlText, "CONSTRAINT uk_comm_msg_insight UNIQUE (org_id, message_id)") {
		t.Errorf("Migration 142 missing unique constraint on (org_id, message_id)")
	}

	if !strings.Contains(sqlText, "INDEX idx_comm_insights_thread (org_id, thread_id)") {
		t.Errorf("Migration 142 missing index on (org_id, thread_id)")
	}

	if !strings.Contains(sqlText, "INDEX idx_comm_insights_status (org_id, processing_status, is_logistics_related)") {
		t.Errorf("Migration 142 missing index on (org_id, processing_status, is_logistics_related)")
	}
}
