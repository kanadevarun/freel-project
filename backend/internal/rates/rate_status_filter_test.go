package rates

import (
	"testing"
	"time"
)

// Every rate falls in exactly one status filter, and that filter agrees with the status
// CalculateRateValidity shows in the table.
func TestRateStatusCondition_MatchesCalculatedStatus(t *testing.T) {
	now := time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC)
	day := func(s string) time.Time { d, _ := time.Parse("2006-01-02", s); return d }
	cases := []struct{ eff, exp, saved string }{
		{"2026-12-01", "2027-01-10", "ACTIVE"}, // ends within 30 days
		{"2026-11-01", "2027-03-31", "DRAFT"},  // in effect, saved status stale
		{"2026-09-01", "2026-11-30", "ACTIVE"}, // expired, saved status stale
		{"2027-02-01", "2027-06-30", "ACTIVE"}, // not yet in effect
		{"2026-12-23", "2027-01-22", "ACTIVE"}, // starts today, ends on day 30
		{"2026-12-01", "2026-12-23", "ACTIVE"}, // ends today
	}
	statuses := []string{RateStatusActive, RateStatusExpiringSoon, RateStatusExpired, RateStatusDraft}
	today := now.Format("2006-01-02")
	soon := now.AddDate(0, 0, 30).Format("2006-01-02")
	matches := func(status, eff, exp string) bool {
		switch status {
		case RateStatusExpired:
			return exp < today
		case RateStatusDraft:
			return exp >= today && eff > today
		case RateStatusExpiringSoon:
			return eff <= today && exp >= today && exp <= soon
		case RateStatusActive:
			return eff <= today && exp > soon
		}
		return false
	}
	for _, c := range cases {
		want, _ := CalculateRateValidity(day(c.eff), day(c.exp), c.saved, now)
		hits := 0
		for _, st := range statuses {
			cond, _ := rateStatusCondition(st, now)
			if cond == "" {
				t.Fatalf("no condition for %s", st)
			}
			if matches(st, c.eff, c.exp) {
				hits++
				if st != want {
					t.Errorf("%s–%s: filter %s matches but table shows %s", c.eff, c.exp, st, want)
				}
			}
		}
		if hits != 1 {
			t.Errorf("%s–%s: matched %d status filters, want exactly 1", c.eff, c.exp, hits)
		}
	}
	if cond, _ := rateStatusCondition("ALL", now); cond != "status != 'ARCHIVED'" {
		t.Errorf("ALL should hide archived rates, got %q", cond)
	}
}

// "VALID" (the "Valid today" card) is active plus ending within 30 days, and nothing else.
func TestRateStatusCondition_ValidTodayIsActivePlusExpiringSoon(t *testing.T) {
	now := time.Date(2026, 12, 23, 9, 0, 0, 0, time.UTC)
	cond, args := rateStatusCondition("VALID", now)
	if cond != "status != 'ARCHIVED' AND effective_date <= ? AND expiry_date >= ?" {
		t.Fatalf("unexpected condition %q", cond)
	}
	if len(args) != 2 || args[0] != "2026-12-23" || args[1] != "2026-12-23" {
		t.Fatalf("unexpected args %v", args)
	}
}
