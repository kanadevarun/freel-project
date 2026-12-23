package migrations_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMigration138_SyntaxAndCompatibility(t *testing.T) {
	migrationPath := filepath.Join(".", "138_communications_email_workspace.sql")
	content, err := os.ReadFile(migrationPath)
	require.NoError(t, err, "Migration 138 file must be readable")

	sqlText := string(content)

	// 1. Verify standard Up / Down blocks
	assert.Contains(t, sqlText, "-- +migrate Up", "Migration must have an Up block")
	assert.Contains(t, sqlText, "-- +migrate Down", "Migration must have a Down block")

	// 2. Verify Up migration syntax for comm_accounts
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS comm_accounts", "Up migration must create comm_accounts")
	assert.Contains(t, sqlText, "org_id BIGINT NOT NULL", "Must enforce tenant isolation org_id")
	assert.Contains(t, sqlText, "user_id BIGINT NOT NULL", "Must store user_id ownership")
	assert.Contains(t, sqlText, "provider VARCHAR(50) NOT NULL DEFAULT 'OUTLOOK'", "Must support default OUTLOOK provider")
	assert.Contains(t, sqlText, "email_address VARCHAR(255) NOT NULL", "Must store email_address")
	assert.Contains(t, sqlText, "access_level VARCHAR(50) NOT NULL DEFAULT 'PRIVATE'", "Must support access_level (PRIVATE, SHARED_TEAM, ORGANIZATION)")
	assert.Contains(t, sqlText, "allowed_roles JSON NULL", "Must support allowed_roles JSON")
	assert.Contains(t, sqlText, "status VARCHAR(50) NOT NULL DEFAULT 'CONNECTED'", "Must track account status")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_comm_account_org_email (org_id, email_address)", "Must enforce uniqueness per tenant and email")

	// 3. Verify Up migration syntax for comm_folders
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS comm_folders", "Up migration must create comm_folders")
	assert.Contains(t, sqlText, "account_id BIGINT NOT NULL", "Must reference account_id")
	assert.Contains(t, sqlText, "provider_folder_id VARCHAR(255) NOT NULL", "Must store provider_folder_id")
	assert.Contains(t, sqlText, "folder_type VARCHAR(50) NOT NULL DEFAULT 'CUSTOM'", "Must categorize folder_type")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_comm_folder_provider (account_id, provider_folder_id)", "Must enforce unique folder per account")
	assert.Contains(t, sqlText, "FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE", "Cascade delete when account is removed")

	// 4. Verify Up migration syntax for comm_threads
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS comm_threads", "Up migration must create comm_threads")
	assert.Contains(t, sqlText, "provider_thread_id VARCHAR(255) NOT NULL", "Must store provider_thread_id")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_comm_thread_provider (account_id, provider_thread_id)", "Must enforce unique thread per account")

	// 5. Verify Up migration syntax for comm_messages
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS comm_messages", "Up migration must create comm_messages")
	assert.Contains(t, sqlText, "thread_id BIGINT NOT NULL", "Must reference thread_id")
	assert.Contains(t, sqlText, "provider_message_id VARCHAR(255) NOT NULL", "Must store provider_message_id (ImmutableId)")
	assert.Contains(t, sqlText, "recipients JSON NOT NULL", "Must store recipients JSON")
	assert.Contains(t, sqlText, "body_text MEDIUMTEXT NULL", "Must support large text body")
	assert.Contains(t, sqlText, "body_html MEDIUMTEXT NULL", "Must support large HTML body")
	assert.Contains(t, sqlText, "UNIQUE KEY uq_comm_msg_provider (account_id, provider_message_id)", "Must enforce unique message per account")

	// 6. Verify Up migration syntax for comm_attachments
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS comm_attachments", "Up migration must create comm_attachments")
	assert.Contains(t, sqlText, "message_id BIGINT NOT NULL", "Must reference message_id")
	assert.Contains(t, sqlText, "storage_path VARCHAR(500) NOT NULL", "Must store encrypted file storage path")

	// 7. Verify Up migration syntax for comm_subscriptions
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS comm_subscriptions", "Up migration must create comm_subscriptions")
	assert.Contains(t, sqlText, "provider_subscription_id VARCHAR(255) NOT NULL", "Must store provider_subscription_id")

	// 8. Verify Up migration syntax for CRM association bridges
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS comm_lead_associations", "Up migration must create comm_lead_associations")
	assert.Contains(t, sqlText, "lead_id BIGINT NOT NULL", "Must reference lead_id")
	assert.Contains(t, sqlText, "CREATE TABLE IF NOT EXISTS comm_customer_associations", "Up migration must create comm_customer_associations")
	assert.Contains(t, sqlText, "customer_id BIGINT NOT NULL", "Must reference customer_id")

	// 9. Verify Down migration drops
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS comm_customer_associations;", "Down must drop comm_customer_associations")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS comm_lead_associations;", "Down must drop comm_lead_associations")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS comm_subscriptions;", "Down must drop comm_subscriptions")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS comm_attachments;", "Down must drop comm_attachments")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS comm_messages;", "Down must drop comm_messages")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS comm_threads;", "Down must drop comm_threads")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS comm_folders;", "Down must drop comm_folders")
	assert.Contains(t, sqlText, "DROP TABLE IF EXISTS comm_accounts;", "Down must drop comm_accounts")
}

