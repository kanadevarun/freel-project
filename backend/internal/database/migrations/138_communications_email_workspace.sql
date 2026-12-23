-- ==============================================================================
-- 138_communications_email_workspace.sql
-- Canonical Migration: LogisticsHQ Standalone Email & Communications Workspace Foundation
-- Target Engine: MySQL 8.0 GA / MariaDB / AWS RDS MySQL
-- ==============================================================================

-- +migrate Up
-- 1. Connected Email Accounts (User-Scoped, Role-Scoped, Multi-Tenant)
CREATE TABLE IF NOT EXISTS comm_accounts (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    provider VARCHAR(50) NOT NULL DEFAULT 'OUTLOOK', -- 'OUTLOOK', 'GMAIL'
    email_address VARCHAR(255) NOT NULL,
    display_name VARCHAR(255) NOT NULL DEFAULT '',
    access_level VARCHAR(50) NOT NULL DEFAULT 'PRIVATE', -- 'PRIVATE', 'SHARED_TEAM', 'ORGANIZATION'
    allowed_roles JSON NULL, -- e.g. ["OPERATIONS", "PRICING"] when access_level = 'SHARED_TEAM'
    status VARCHAR(50) NOT NULL DEFAULT 'CONNECTED', -- 'CONNECTED', 'SYNCING', 'ERROR', 'DISCONNECTED'
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    access_token_encrypted TEXT NULL,
    refresh_token_encrypted TEXT NULL,
    token_expires_at DATETIME NULL,
    oauth_scopes TEXT NULL,
    provider_account_id VARCHAR(255) NOT NULL DEFAULT '',
    last_synced_at DATETIME NULL,
    last_sync_error TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_account_org_email (org_id, email_address),
    INDEX idx_comm_account_user (org_id, user_id),
    INDEX idx_comm_account_status (org_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Mailbox Folders
CREATE TABLE IF NOT EXISTS comm_folders (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    provider_folder_id VARCHAR(255) NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    folder_type VARCHAR(50) NOT NULL DEFAULT 'CUSTOM', -- 'INBOX', 'SENT', 'DRAFTS', 'ARCHIVE', 'TRASH', 'CUSTOM'
    parent_folder_id BIGINT NULL,
    total_item_count INT NOT NULL DEFAULT 0,
    unread_item_count INT NOT NULL DEFAULT 0,
    sync_cursor TEXT NULL, -- OData DeltaLink for Microsoft Graph
    last_synced_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_folder_provider (account_id, provider_folder_id),
    INDEX idx_comm_folder_account_type (account_id, folder_type),
    CONSTRAINT fk_comm_folder_account FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Consolidated Conversation Threads
CREATE TABLE IF NOT EXISTS comm_threads (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    provider_thread_id VARCHAR(255) NOT NULL, -- Microsoft Graph conversationId
    subject VARCHAR(500) NOT NULL DEFAULT '',
    snippet VARCHAR(500) NOT NULL DEFAULT '',
    first_message_at DATETIME NOT NULL,
    last_message_at DATETIME NOT NULL,
    message_count INT NOT NULL DEFAULT 1,
    unread_count INT NOT NULL DEFAULT 0,
    has_attachments BOOLEAN NOT NULL DEFAULT FALSE,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    is_starred BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_thread_provider (account_id, provider_thread_id),
    INDEX idx_comm_thread_last_msg (account_id, last_message_at DESC),
    INDEX idx_comm_thread_org (org_id, last_message_at DESC),
    CONSTRAINT fk_comm_thread_account FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Interactive Email Messages
CREATE TABLE IF NOT EXISTS comm_messages (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    thread_id BIGINT NOT NULL,
    folder_id BIGINT NULL,
    org_id BIGINT NOT NULL,
    provider_message_id VARCHAR(255) NOT NULL, -- Microsoft Graph ImmutableId
    internet_message_id VARCHAR(255) NULL,     -- Standard RFC 822 Message-ID
    conversation_index VARCHAR(255) NULL,      -- Graph conversationIndex
    sender_name VARCHAR(255) NOT NULL DEFAULT '',
    sender_email VARCHAR(255) NOT NULL,
    recipients JSON NOT NULL,                  -- [{"name": "...", "email": "..."}]
    cc_recipients JSON NULL,
    bcc_recipients JSON NULL,
    subject VARCHAR(500) NOT NULL DEFAULT '',
    body_snippet VARCHAR(500) NOT NULL DEFAULT '',
    body_text MEDIUMTEXT NULL,
    body_html MEDIUMTEXT NULL,
    has_attachments BOOLEAN NOT NULL DEFAULT FALSE,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    is_draft BOOLEAN NOT NULL DEFAULT FALSE,
    sent_at DATETIME NULL,
    received_at DATETIME NOT NULL,
    in_reply_to VARCHAR(255) NULL,
    references_header TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_msg_provider (account_id, provider_message_id),
    INDEX idx_comm_msg_thread (thread_id, received_at ASC),
    INDEX idx_comm_msg_folder (folder_id, received_at DESC),
    INDEX idx_comm_msg_rfc (internet_message_id),
    INDEX idx_comm_msg_sender (org_id, sender_email),
    CONSTRAINT fk_comm_msg_thread FOREIGN KEY (thread_id) REFERENCES comm_threads(id) ON DELETE CASCADE,
    CONSTRAINT fk_comm_msg_account FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Email Attachments
CREATE TABLE IF NOT EXISTS comm_attachments (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    message_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    provider_attachment_id VARCHAR(255) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(150) NOT NULL DEFAULT 'application/octet-stream',
    size_bytes BIGINT NOT NULL DEFAULT 0,
    is_inline BOOLEAN NOT NULL DEFAULT FALSE,
    content_id VARCHAR(255) NULL,
    storage_path VARCHAR(500) NOT NULL, -- Local encrypted path or S3 key
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_comm_att_message (message_id),
    CONSTRAINT fk_comm_att_message FOREIGN KEY (message_id) REFERENCES comm_messages(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Graph Webhook Change Subscriptions
CREATE TABLE IF NOT EXISTS comm_subscriptions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account_id BIGINT NOT NULL,
    org_id BIGINT NOT NULL,
    provider_subscription_id VARCHAR(255) NOT NULL,
    resource_path VARCHAR(255) NOT NULL, -- e.g. "me/mailFolders('inbox')/messages"
    change_type VARCHAR(100) NOT NULL DEFAULT 'created,updated',
    notification_url VARCHAR(500) NOT NULL,
    client_state_encrypted TEXT NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    renewed_at DATETIME NULL,
    UNIQUE KEY uq_comm_sub_provider (provider_subscription_id),
    INDEX idx_comm_sub_expires (expires_at),
    CONSTRAINT fk_comm_sub_account FOREIGN KEY (account_id) REFERENCES comm_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. CRM Lead Associations Bridge
CREATE TABLE IF NOT EXISTS comm_lead_associations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    thread_id BIGINT NOT NULL,
    message_id BIGINT NULL,
    lead_id BIGINT NOT NULL,
    associated_by_user_id BIGINT NOT NULL,
    association_type VARCHAR(50) NOT NULL DEFAULT 'MANUAL_LINK', -- 'AUTOMATIC_MATCH', 'MANUAL_LINK', 'AI_CLASSIFIED'
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_lead_thread (thread_id, lead_id),
    INDEX idx_comm_lead_assoc (org_id, lead_id),
    CONSTRAINT fk_comm_lead_thread FOREIGN KEY (thread_id) REFERENCES comm_threads(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. CRM Customer Associations Bridge
CREATE TABLE IF NOT EXISTS comm_customer_associations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    org_id BIGINT NOT NULL,
    thread_id BIGINT NOT NULL,
    message_id BIGINT NULL,
    customer_id BIGINT NOT NULL,
    associated_by_user_id BIGINT NOT NULL,
    association_type VARCHAR(50) NOT NULL DEFAULT 'MANUAL_LINK',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_comm_cust_thread (thread_id, customer_id),
    INDEX idx_comm_cust_assoc (org_id, customer_id),
    CONSTRAINT fk_comm_cust_thread FOREIGN KEY (thread_id) REFERENCES comm_threads(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +migrate Down
DROP TABLE IF EXISTS comm_customer_associations;
DROP TABLE IF EXISTS comm_lead_associations;
DROP TABLE IF EXISTS comm_subscriptions;
DROP TABLE IF EXISTS comm_attachments;
DROP TABLE IF EXISTS comm_messages;
DROP TABLE IF EXISTS comm_threads;
DROP TABLE IF EXISTS comm_folders;
DROP TABLE IF EXISTS comm_accounts;

