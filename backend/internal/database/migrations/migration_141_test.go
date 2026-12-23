package migrations

import (
	"os"
	"strings"
	"testing"
)

func TestMigration141_SyntaxAndCompatibility(t *testing.T) {
	content, err := os.ReadFile("141_communications_rfq_associations.sql")
	if err != nil {
		t.Fatalf("Failed to read migration 141 file: %v", err)
	}

	sqlText := string(content)

	// Check table creation
	if !strings.Contains(sqlText, "CREATE TABLE IF NOT EXISTS comm_rfq_associations") {
		t.Errorf("Migration 141 must create comm_rfq_associations table")
	}

	// Verify required columns
	requiredColumns := []string{
		"org_id BIGINT NOT NULL",
		"thread_id BIGINT NOT NULL",
		"rfq_id BIGINT NOT NULL",
		"associated_by_user_id BIGINT NOT NULL",
		"association_type VARCHAR(50)",
		"created_at DATETIME",
	}

	for _, col := range requiredColumns {
		if !strings.Contains(sqlText, col) {
			t.Errorf("Migration 141 missing required column definition: %s", col)
		}
	}

	// Verify constraints
	if !strings.Contains(sqlText, "UNIQUE KEY uq_comm_rfq_thread (thread_id, rfq_id)") {
		t.Errorf("Migration 141 missing unique constraint on (thread_id, rfq_id)")
	}

	if !strings.Contains(sqlText, "INDEX idx_comm_rfq_assoc (org_id, rfq_id)") {
		t.Errorf("Migration 141 missing index on (org_id, rfq_id)")
	}

	if !strings.Contains(sqlText, "CONSTRAINT fk_comm_rfq_thread FOREIGN KEY (thread_id) REFERENCES comm_threads(id) ON DELETE CASCADE") {
		t.Errorf("Migration 141 missing foreign key constraint to comm_threads")
	}

	// Verify down migration
	if !strings.Contains(sqlText, "DROP TABLE IF EXISTS comm_rfq_associations") {
		t.Errorf("Migration 141 missing down migration for comm_rfq_associations")
	}
}

