package approvals

import (
	"errors"
	"fmt"
	"strings"
	"testing"
)

func TestUserErrorHidesInternals(t *testing.T) {
	cases := map[error]string{
		ErrInvalidInput{"Add a title for the request."}: "Add a title for the request.",
		ErrInvalidLink: "One of the linked records was not found in your company.",
		fmt.Errorf("policy violation: separation of duties required. An operator cannot approve"):   "You can't approve your own request. Ask another approver.",
		fmt.Errorf("forbidden: role 'SALES' lacks required permission 'finance:approve'"):           "Your role can't make this decision.",
		fmt.Errorf("conflict: approval request 4 is in status 'Approved' and is no longer pending"): "This request has already been decided.",
		fmt.Errorf("rejection reason is required"):                                                  "Add a reason.",
		fmt.Errorf("approval request 9 not found"):                                                  "That request was not found.",
	}
	for err, want := range cases {
		if got := userError(err); got != want {
			t.Errorf("userError(%v) = %q, want %q", err, got, want)
		}
	}
	leak := errors.New("Error 1054 (42S22): Unknown column 'x' in 'field list' SELECT * FROM approval_requests")
	if got := userError(leak); strings.Contains(got, "SELECT") || strings.Contains(got, "1054") {
		t.Errorf("database error leaked: %q", got)
	}
}

func TestWeekActivity(t *testing.T) {
	if weekActivity(0, "new") != "" {
		t.Error("no activity should give no trend text")
	}
	if got := weekActivity(2, "approved"); got != "2 approved in the last 7 days" {
		t.Errorf("got %q", got)
	}
}
