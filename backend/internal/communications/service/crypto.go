package service

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"io"
	"os"
	"strings"
)

var (
	ErrDecryptionFailed = errors.New("communications crypto: decryption failed or data corrupted")
	ErrEmptyPlaintext   = errors.New("communications crypto: plaintext cannot be empty")
)

// TokenCipher provides authenticated AES-256-GCM encryption for stored tokens and webhook secrets.
type TokenCipher struct {
	key []byte
}

// NewTokenCipher initializes a TokenCipher using the provided 32-byte secret or env var.
func NewTokenCipher(secret string) *TokenCipher {
	if secret == "" {
		secret = os.Getenv("COMMUNICATIONS_ENCRYPTION_KEY")
	}
	if secret == "" {
		secret = os.Getenv("MAILBOX_ENCRYPTION_KEY")
	}
	if secret == "" {
		env := os.Getenv("APP_ENV")
		if env == "" {
			env = os.Getenv("ENVIRONMENT")
		}
		if strings.EqualFold(env, "production") {
			panic("FATAL: COMMUNICATIONS_ENCRYPTION_KEY or MAILBOX_ENCRYPTION_KEY must be set in production environment")
		}
		// Secure default derived for development/testing
		secret = "logisticshq-default-comm-dev-secret-key-32b!"
	}

	// Derive strict 32-byte AES-256 key via SHA-256
	h := sha256.Sum256([]byte(secret))
	return &TokenCipher{key: h[:]}
}

// Encrypt encrypts plaintext using AES-256-GCM with a unique 12-byte nonce prepended to the ciphertext.
func (c *TokenCipher) Encrypt(plaintext string) (string, error) {
	if plaintext == "" {
		return "", ErrEmptyPlaintext
	}

	block, err := aes.NewCipher(c.key)
	if err != nil {
		return "", err
	}

	aesGCM, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}

	nonce := make([]byte, aesGCM.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}

	ciphertext := aesGCM.Seal(nonce, nonce, []byte(plaintext), nil)
	return base64.StdEncoding.EncodeToString(ciphertext), nil
}

// Decrypt decodes base64 and decrypts AES-256-GCM ciphertext, extracting the nonce.
func (c *TokenCipher) Decrypt(encodedCiphertext string) (string, error) {
	data, err := base64.StdEncoding.DecodeString(encodedCiphertext)
	if err != nil {
		return "", ErrDecryptionFailed
	}

	block, err := aes.NewCipher(c.key)
	if err != nil {
		return "", err
	}

	aesGCM, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}

	nonceSize := aesGCM.NonceSize()
	if len(data) < nonceSize {
		return "", ErrDecryptionFailed
	}

	nonce, ciphertext := data[:nonceSize], data[nonceSize:]
	plaintext, err := aesGCM.Open(nil, nonce, ciphertext, nil)
	if err != nil {
		return "", ErrDecryptionFailed
	}

	return string(plaintext), nil
}

