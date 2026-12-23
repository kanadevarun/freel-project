package customers

import "testing"

// The list falls back to the saved score when no health check exists yet,
// so the score-to-status rule must match the intelligence engine's.
func TestHealthStatusFromScore(t *testing.T) {
	cases := map[int]string{
		100: HealthStatusHealthy, 80: HealthStatusHealthy,
		79: HealthStatusWatch, 60: HealthStatusWatch,
		59: HealthStatusAtRisk, 30: HealthStatusAtRisk,
		29: HealthStatusCritical, 0: HealthStatusCritical,
	}
	for score, want := range cases {
		if got := HealthStatusFromScore(score); got != want {
			t.Errorf("HealthStatusFromScore(%d) = %s, want %s", score, got, want)
		}
	}
}
