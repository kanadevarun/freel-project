package contracts

import (
	"strings"
	"testing"
)

func TestContractStatusCondition(t *testing.T) {
	// Archived contracts appear only under the Archived filter.
	for _, st := range []string{"", "ALL", "ACTIVE", "EXPIRED", "DRAFT"} {
		cond, _ := contractStatusCondition(st)
		if !strings.Contains(cond, "archived_at IS NULL") {
			t.Errorf("%q should hide archived contracts: %s", st, cond)
		}
	}
	if cond, _ := contractStatusCondition("archived"); !strings.Contains(cond, "archived_at IS NOT NULL") {
		t.Errorf("ARCHIVED should show archived contracts: %s", cond)
	}
	// Active and Expired use the date-aware status, so a contract saved as ACTIVE
	// after its expiry date is listed under Expired.
	for _, st := range []string{"ACTIVE", "expired"} {
		cond, args := contractStatusCondition(st)
		if !strings.Contains(cond, effectiveStatusSQL) || len(args) != 1 || args[0] != strings.ToUpper(st) {
			t.Errorf("%q: cond=%s args=%v", st, cond, args)
		}
	}
	// User input is passed as a parameter, never pasted into the SQL.
	evil := "DRAFT' OR '1'='1"
	cond, args := contractStatusCondition(evil)
	if strings.Contains(cond, "'1'='1") || len(args) != 1 {
		t.Errorf("status must be a parameter: cond=%s args=%v", cond, args)
	}
}
