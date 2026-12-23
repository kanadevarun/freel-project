package domain_test

import (
	"testing"
	"time"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestEmailAccount_Validation(t *testing.T) {
	validAccount := domain.EmailAccount{
		OrgID:        1001,
		UserID:       2001,
		Provider:     domain.ProviderOutlook,
		EmailAddress: "freight@example.com",
		DisplayName:  "Freight Operations",
		AccessLevel:  domain.AccessLevelSharedTeam,
		AllowedRoles: domain.JSONRoles{"OPERATIONS", "PRICING"},
		Status:       domain.AccountStatusConnected,
	}

	t.Run("Valid account passes", func(t *testing.T) {
		assert.NoError(t, validAccount.Validate())
	})

	t.Run("Invalid OrgID fails", func(t *testing.T) {
		a := validAccount
		a.OrgID = 0
		assert.ErrorIs(t, a.Validate(), domain.ErrInvalidAccountData)
	})

	t.Run("Invalid UserID fails", func(t *testing.T) {
		a := validAccount
		a.UserID = -1
		assert.ErrorIs(t, a.Validate(), domain.ErrInvalidAccountData)
	})

	t.Run("Invalid Email fails", func(t *testing.T) {
		a := validAccount
		a.EmailAddress = "invalid-email"
		assert.ErrorIs(t, a.Validate(), domain.ErrInvalidAccountData)
	})

	t.Run("Invalid Provider fails", func(t *testing.T) {
		a := validAccount
		a.Provider = "YAHOO"
		assert.ErrorIs(t, a.Validate(), domain.ErrInvalidAccountData)
	})

	t.Run("Invalid AccessLevel fails", func(t *testing.T) {
		a := validAccount
		a.AccessLevel = "PUBLIC_GLOBAL"
		assert.ErrorIs(t, a.Validate(), domain.ErrInvalidAccountData)
	})
}

func TestEmailAccount_RoleEvaluation(t *testing.T) {
	account := domain.EmailAccount{
		OrgID:        1001,
		UserID:       2001,
		Provider:     domain.ProviderOutlook,
		EmailAddress: "pricing@freel.com",
		AccessLevel:  domain.AccessLevelSharedTeam,
		AllowedRoles: domain.JSONRoles{"PRICING", "OPERATIONS"},
	}

	assert.True(t, account.HasRole("PRICING"))
	assert.True(t, account.HasRole("pricing"))     // Case-insensitive
	assert.True(t, account.HasRole(" operations ")) // Trim spaces
	assert.False(t, account.HasRole("SALES"))
	assert.False(t, account.HasRole(""))
}

func TestEmailAccount_CanAccess(t *testing.T) {
	t.Run("Private Mailbox", func(t *testing.T) {
		account := domain.EmailAccount{
			OrgID:       1001,
			UserID:      2001,
			AccessLevel: domain.AccessLevelPrivate,
		}

		assert.True(t, account.CanAccess(2001, "SALES"), "Owner must have access")
		assert.False(t, account.CanAccess(2002, "SALES"), "Non-owner must not have access")
		assert.False(t, account.CanAccess(2002, "SUPER_ADMIN"), "SuperAdmin cannot read private employee mail")
	})

	t.Run("Shared Team Mailbox", func(t *testing.T) {
		account := domain.EmailAccount{
			OrgID:        1001,
			UserID:       2001,
			AccessLevel:  domain.AccessLevelSharedTeam,
			AllowedRoles: domain.JSONRoles{"OPERATIONS", "PRICING"},
		}

		assert.True(t, account.CanAccess(2002, "OPERATIONS"), "User with assigned role must have access")
		assert.True(t, account.CanAccess(2003, "PRICING"), "User with assigned role must have access")
		assert.True(t, account.CanAccess(9999, "SUPER_ADMIN"), "SuperAdmin has team access")
		assert.False(t, account.CanAccess(2004, "SALES"), "User without assigned role must be denied")
	})

	t.Run("Organization Mailbox", func(t *testing.T) {
		account := domain.EmailAccount{
			OrgID:       1001,
			UserID:      2001,
			AccessLevel: domain.AccessLevelOrganization,
		}

		assert.True(t, account.CanAccess(2002, "SALES"), "Any org member has access")
		assert.True(t, account.CanAccess(2003, "OPERATIONS"), "Any org member has access")
		assert.True(t, account.CanAccess(9999, "GUEST"), "Any authenticated org member has access")
	})
}

func TestEmailAccount_ToSummary(t *testing.T) {
	token := "encrypted-token-secret"
	refresh := "encrypted-refresh-secret"
	now := time.Now()

	account := domain.EmailAccount{
		ID:                    101,
		OrgID:                 1001,
		UserID:                2001,
		Provider:              domain.ProviderOutlook,
		EmailAddress:          "test@example.com",
		DisplayName:           "Test Inbox",
		AccessLevel:           domain.AccessLevelPrivate,
		AllowedRoles:          domain.JSONRoles{"OPERATIONS"},
		Status:                domain.AccountStatusConnected,
		IsPrimary:             true,
		AccessTokenEncrypted:  &token,
		RefreshTokenEncrypted: &refresh,
		TokenExpiresAt:        &now,
		CreatedAt:             now,
	}

	summary := account.ToSummary()

	assert.Equal(t, int64(101), summary.ID)
	assert.Equal(t, int64(1001), summary.OrgID)
	assert.Equal(t, int64(2001), summary.UserID)
	assert.Equal(t, "test@example.com", summary.EmailAddress)
	assert.Equal(t, "CONNECTED", summary.Status)
	assert.True(t, summary.IsPrimary)
	assert.Equal(t, []string{"OPERATIONS"}, summary.AllowedRoles)
}

func TestJSONRoles_Scan(t *testing.T) {
	var roles domain.JSONRoles

	// Scan string
	err := roles.Scan(`["OPERATIONS", "PRICING"]`)
	require.NoError(t, err)
	assert.Equal(t, domain.JSONRoles{"OPERATIONS", "PRICING"}, roles)

	// Scan bytes
	err = roles.Scan([]byte(`["ADMIN"]`))
	require.NoError(t, err)
	assert.Equal(t, domain.JSONRoles{"ADMIN"}, roles)

	// Scan nil
	err = roles.Scan(nil)
	require.NoError(t, err)
	assert.Empty(t, roles)
}

