package migrations

import (
	"reflect"
	"testing"
)

func TestSplitAlterTableKeepsNonAddClauses(t *testing.T) {
	stmt := "ALTER TABLE customers\n  ADD COLUMN contact_name VARCHAR(255) NULL AFTER industry,\n  ADD COLUMN contact_email VARCHAR(255) NULL,\n  MODIFY COLUMN company_id BIGINT NULL"
	got := splitAlterTableAddColumns(stmt)
	want := []string{
		"ALTER TABLE customers ADD COLUMN contact_name VARCHAR(255) NULL AFTER industry",
		"ALTER TABLE customers ADD COLUMN contact_email VARCHAR(255) NULL",
		"ALTER TABLE customers MODIFY COLUMN company_id BIGINT NULL",
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("split =\n%q\nwant\n%q", got, want)
	}
}

func TestSplitAlterTableIndexesAndKeys(t *testing.T) {
	stmt := "ALTER TABLE quotes ADD COLUMN rfq_id BIGINT NULL, ADD INDEX idx_rfq (rfq_id), ADD FOREIGN KEY (rfq_id) REFERENCES rfqs(id), DROP COLUMN old_col"
	got := splitAlterTableAddColumns(stmt)
	want := []string{
		"ALTER TABLE quotes ADD COLUMN rfq_id BIGINT NULL",
		"ALTER TABLE quotes ADD INDEX idx_rfq (rfq_id)",
		"ALTER TABLE quotes ADD FOREIGN KEY (rfq_id) REFERENCES rfqs(id)",
		"ALTER TABLE quotes DROP COLUMN old_col",
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("split =\n%q\nwant\n%q", got, want)
	}
}
