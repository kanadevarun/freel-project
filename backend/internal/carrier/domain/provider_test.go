package domain_test

import (
	"encoding/json"
	"fmt"
	"testing"

	"github.com/freel/backend/internal/carrier/domain"
	"github.com/freel/backend/internal/common/crypto"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCarrierProvider_ONE_CredentialFields(t *testing.T) {
	provider := &domain.CarrierProvider{
		Code: "ONE",
		SCAC: "ONEY",
		Name: "Ocean Network Express",
	}

	provider.UnmarshalDBFields()

	require.Len(t, provider.CredentialFields, 5, "ONE provider must declare exactly 5 credential fields")

	fieldMap := make(map[string]domain.CredentialField)
	for _, f := range provider.CredentialFields {
		fieldMap[f.Key] = f
	}

	// 1. api_key (required password)
	apiKeyField, exists := fieldMap["api_key"]
	require.True(t, exists, "api_key field must be declared for ONE")
	assert.Equal(t, "password", apiKeyField.Type)
	assert.True(t, apiKeyField.Required)
	assert.Contains(t, apiKeyField.Label, "apikey")

	// 2. client_id (required text)
	clientIDField, exists := fieldMap["client_id"]
	require.True(t, exists, "client_id field must be declared for ONE")
	assert.Equal(t, "text", clientIDField.Type)
	assert.True(t, clientIDField.Required)

	// 3. client_secret (required password)
	clientSecretField, exists := fieldMap["client_secret"]
	require.True(t, exists, "client_secret field must be declared for ONE")
	assert.Equal(t, "password", clientSecretField.Type)
	assert.True(t, clientSecretField.Required)

	// 4. account_id (optional text)
	accountIDField, exists := fieldMap["account_id"]
	require.True(t, exists, "account_id field must be declared for ONE")
	assert.Equal(t, "text", accountIDField.Type)
	assert.False(t, accountIDField.Required)

	// 5. base_url (optional text): override for UAT or private gateways
	baseURLField, exists := fieldMap["base_url"]
	require.True(t, exists, "base_url field must be declared for ONE")
	assert.Equal(t, "text", baseURLField.Type)
	assert.False(t, baseURLField.Required)
}

func TestCarrierProvider_ONE_CredentialMasking(t *testing.T) {
	rawCredentials := map[string]interface{}{
		"api_key":       "one-test-api-key-99881122",
		"client_id":     "one-oauth-client-id-4455",
		"client_secret": "one-ultra-secret-password-xyz999",
		"account_id":    "ONE-CUST-90210",
	}

	rawJSON, err := json.Marshal(rawCredentials)
	require.NoError(t, err)

	masked := domain.MaskCredentials(string(rawJSON))

	// client_secret contains "secret" -> must be fully masked
	assert.Equal(t, "••••••••", masked["client_secret"], "client_secret must be strictly masked")

	// api_key contains "key" (valLen > 4) -> masked with only last 4 chars
	assert.Equal(t, "••••••••1122", masked["api_key"], "api_key should reveal at most last 4 chars")

	// client_id -> masked with only last 4 chars
	assert.Equal(t, "••••••••4455", masked["client_id"])

	// account_id -> masked with only last 4 chars
	assert.Equal(t, "••••••••0210", masked["account_id"])
}

func TestCarrierProvider_ONE_DecryptedCredentialsSafety(t *testing.T) {
	creds := domain.DecryptedCredentials{
		APIKey:       "one-api-key-secret-12345",
		ClientID:     "one-client-id-abcde",
		ClientSecret: "one-secret-token-xyz987",
		AccountID:    "ONE-ACCT-999",
	}

	// String() and GoString() must never leak cleartext secrets
	assert.Equal(t, "[PROTECTED_CARRIER_CREDENTIALS]", creds.String())
	assert.Equal(t, "[PROTECTED_CARRIER_CREDENTIALS]", creds.GoString())

	// Formatting with %s, %v, %+v, %#v
	formatted := fmt.Sprintf("%s | %v | %+v | %#v", creds, creds, creds, creds)
	assert.NotContains(t, formatted, "one-api-key-secret-12345")
	assert.NotContains(t, formatted, "one-secret-token-xyz987")
}

func TestCarrierProvider_ONE_EncryptionDecryptionRoundtrip(t *testing.T) {
	encryptionKey := "LogisticHQ_Test_Carrier_Key_32B!"

	originalCreds := map[string]interface{}{
		"api_key":       "one-prod-api-key-abcdef",
		"client_id":     "one-prod-client-id-1234",
		"client_secret": "one-prod-client-secret-987654321",
		"account_id":    "ONE-CUST-8833",
	}

	rawBytes, err := json.Marshal(originalCreds)
	require.NoError(t, err)

	// Encrypt using project crypto library
	ciphertext, err := crypto.Encrypt(string(rawBytes), encryptionKey)
	require.NoError(t, err)
	assert.NotEmpty(t, ciphertext)
	assert.NotEqual(t, string(rawBytes), ciphertext)
	assert.NotContains(t, ciphertext, "one-prod-api-key-abcdef")
	assert.NotContains(t, ciphertext, "one-prod-client-secret-987654321")

	// Decrypt
	decryptedPlaintext, err := crypto.Decrypt(ciphertext, encryptionKey)
	require.NoError(t, err)
	assert.Equal(t, string(rawBytes), decryptedPlaintext)

	// Unmarshal to DecryptedCredentials
	var restoredCreds domain.DecryptedCredentials
	err = json.Unmarshal([]byte(decryptedPlaintext), &restoredCreds)
	require.NoError(t, err)

	assert.Equal(t, "one-prod-api-key-abcdef", restoredCreds.APIKey)
	assert.Equal(t, "one-prod-client-id-1234", restoredCreds.ClientID)
	assert.Equal(t, "one-prod-client-secret-987654321", restoredCreds.ClientSecret)
	assert.Equal(t, "ONE-CUST-8833", restoredCreds.AccountID)
}
