package sportal

import (
	"context"
	"errors"
	"testing"
)

func staffRepo() *mockRepository {
	return &mockRepository{users: map[string]*InternalUserRecord{
		"ceo@freel-demo.local": {UserID: 1, Email: "ceo@freel-demo.local", OrgID: 1, OrgName: "LogisticsHQ Internal", RoleName: "CEO", MembershipStatus: "ACTIVE"},
	}}
}

// The admin portal used to accept a shared password for every staff email on
// every server and always returned test-token.
func TestStaffSignInRejectsSharedPasswordInProduction(t *testing.T) {
	svc := NewService(staffRepo(), "production")
	if _, err := svc.Login(context.Background(), SPortalLoginRequest{Email: "ceo@freel-demo.local", Password: "Password123!"}, "", ""); err == nil {
		t.Fatal("production must not accept the shared dev password")
	}
}

func TestStaffSignInUsesRealPasswordCheck(t *testing.T) {
	svc := NewService(staffRepo(), "production")
	svc.(*serviceImpl).SetPasswordChecker(func(ctx context.Context, email, password string) (string, int32, error) {
		if password == "right-password" {
			return "real-session", 3600, nil
		}
		return "", 0, errors.New("wrong password")
	})
	if _, err := svc.Login(context.Background(), SPortalLoginRequest{Email: "ceo@freel-demo.local", Password: "Password123!"}, "", ""); err == nil {
		t.Fatal("the shared password must not work when a real check is set")
	}
	res, err := svc.Login(context.Background(), SPortalLoginRequest{Email: "ceo@freel-demo.local", Password: "right-password"}, "", "")
	if err != nil {
		t.Fatalf("right password should sign in: %v", err)
	}
	if res.AccessToken != "real-session" || res.ExpiresIn != 3600 {
		t.Fatalf("expected the real session, got %q / %d", res.AccessToken, res.ExpiresIn)
	}
}

func TestStaffSignInDevPasswordOnlyOnDevServers(t *testing.T) {
	svc := NewService(staffRepo(), "development")
	res, err := svc.Login(context.Background(), SPortalLoginRequest{Email: "ceo@freel-demo.local", Password: "Password123!"}, "", "")
	if err != nil || res.AccessToken != "test-token" {
		t.Fatalf("dev server should still accept the dev password: %v", err)
	}
}
