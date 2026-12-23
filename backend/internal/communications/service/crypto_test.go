package service_test

import (
	"testing"

	"github.com/freel/backend/internal/communications/service"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestTokenCipher_EncryptionRoundtrip(t *testing.T) {
	cipher := service.NewTokenCipher("super-secret-production-key-32b!")

	rawSecret := "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.dummyTokenPayload"

	encrypted, err := cipher.Encrypt(rawSecret)
	require.NoError(t, err)
	assert.NotEmpty(t, encrypted)
	assert.NotEqual(t, rawSecret, encrypted)

	decrypted, err := cipher.Decrypt(encrypted)
	require.NoError(t, err)
	assert.Equal(t, rawSecret, decrypted)
}

func TestTokenCipher_NonceUniqueness(t *testing.T) {
	cipher := service.NewTokenCipher("secret-test-key-32-characters!!")
	plaintext := "constant-token-string"

	enc1, err := cipher.Encrypt(plaintext)
	require.NoError(t, err)

	enc2, err := cipher.Encrypt(plaintext)
	require.NoError(t, err)

	// Due to randomized 12-byte nonces, encrypting the same text twice must produce different ciphertexts
	assert.NotEqual(t, enc1, enc2)

	dec1, err := cipher.Decrypt(enc1)
	require.NoError(t, err)
	dec2, err := cipher.Decrypt(enc2)
	require.NoError(t, err)

	assert.Equal(t, plaintext, dec1)
	assert.Equal(t, plaintext, dec2)
}

func TestTokenCipher_TamperResistance(t *testing.T) {
	cipher := service.NewTokenCipher("secret-test-key-32-characters!!")
	encrypted, err := cipher.Encrypt("sensitive-data")
	require.NoError(t, err)

	t.Run("Corrupted ciphertext fails", func(t *testing.T) {
		corrupted := encrypted[:len(encrypted)-4] + "AAAA"
		_, err := cipher.Decrypt(corrupted)
		assert.ErrorIs(t, err, service.ErrDecryptionFailed)
	})

	t.Run("Truncated ciphertext fails", func(t *testing.T) {
		_, err := cipher.Decrypt("short")
		assert.ErrorIs(t, err, service.ErrDecryptionFailed)
	})

	t.Run("Empty ciphertext fails", func(t *testing.T) {
		_, err := cipher.Decrypt("")
		assert.ErrorIs(t, err, service.ErrDecryptionFailed)
	})
}

