package migrations

import (
	"os"
	"strings"
	"testing"
)

func TestMigration143_SyntaxAndCompatibility(t *testing.T) {
	content, err := os.ReadFile("143_communications_email_settings.sql")
	if err != nil {
		t.Fatalf("Failed to read migration 143 file: %v", err)
	}

	sqlText := string(content)

	if !strings.Contains(sqlText, "ALTER TABLE org_email_settings") {
		t.Errorf("Migration 143 must alter org_email_settings table")
	}

	if !strings.Contains(sqlText, "ALTER TABLE comm_accounts") {
		t.Errorf("Migration 143 must alter comm_accounts table")
	}

	requiredColumns := []string{
		"rfq_detection_enabled BOOLEAN NOT NULL DEFAULT TRUE",
		"extract_routes BOOLEAN NOT NULL DEFAULT TRUE",
		"extract_equipment BOOLEAN NOT NULL DEFAULT TRUE",
		"extract_weights BOOLEAN NOT NULL DEFAULT TRUE",
		"extract_volumes BOOLEAN NOT NULL DEFAULT TRUE",
		"extract_incoterms BOOLEAN NOT NULL DEFAULT TRUE",
		"extract_ready_dates BOOLEAN NOT NULL DEFAULT TRUE",
		"extract_attachments BOOLEAN NOT NULL DEFAULT TRUE",
		"confidence_threshold DECIMAL(3,2) NOT NULL DEFAULT 0.80",
		"require_manual_review BOOLEAN NOT NULL DEFAULT TRUE",
		"flag_missing_fields BOOLEAN NOT NULL DEFAULT TRUE",
		"flag_ambiguous_fields BOOLEAN NOT NULL DEFAULT TRUE",
		"clarification_drafts_enabled BOOLEAN NOT NULL DEFAULT TRUE",
		"failure_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE",
		"processing_enabled BOOLEAN NOT NULL DEFAULT TRUE",
	}

	for _, col := range requiredColumns {
		if !strings.Contains(sqlText, col) {
			t.Errorf("Migration 143 missing required column definition: %s", col)
		}
	}
}

